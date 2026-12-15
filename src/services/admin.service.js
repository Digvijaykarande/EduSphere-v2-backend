import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import { hashPassword } from "../lib/bcrypt.js";
import { generateLoginAlias, generateTempPassword } from "../utils/loginAlias.js";
import { encryptCredential, decryptCredential } from "../utils/credentialVault.js";
import { sendWelcomeEmail } from "../utils/email.js";
import { logAudit } from "../utils/audit.js";
import { generateSchoolCode, previewSchoolCode } from "./idGenerator.service.js";
import env from "../config/env.js";
import User from "../models/User.js";
import School from "../models/School.js";
import Student from "../models/Student.js";
import Teacher from "../models/Teacher.js";
import Staff from "../models/Staff.js";
import Section from "../models/Section.js";
import RefreshToken from "../models/RefreshToken.js";
import AuditLog from "../models/AuditLog.js";
import PlatformSettings from "../models/PlatformSettings.js";
import { ROLES, MODULES, MODULE_KEYS, INSTITUTION_TYPES, PLANS } from "../models/constants.js";
import {
  getPlatformSettings,
  invalidatePlatformSettings,
  normalizeModules,
  newSchoolDefaults,
} from "./platformSettings.service.js";

/* ------------------------------------------------------------------ helpers */

const lc = (v) => String(v || "").trim().toLowerCase();
const escapeRegex = (s) => String(s).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function pageArgs({ page, limit }, def = 20) {
  const p = Math.max(1, parseInt(page, 10) || 1);
  const l = Math.min(100, Math.max(1, parseInt(limit, 10) || def));
  return { page: p, limit: l, skip: (p - 1) * l };
}

const meta = (total, page, limit) => ({
  total,
  page,
  limit,
  totalPages: Math.max(1, Math.ceil(total / limit)),
});

function parseValidUntil(v) {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function subscriptionState(school) {
  if (school.isActive === false) return "SUSPENDED";
  const until = school.subscription?.validUntil;
  if (until && new Date(until).getTime() < Date.now()) return "EXPIRED";
  if (school.subscription?.plan === "TRIAL") return "TRIAL";
  return "ACTIVE";
}

function presentSchool(s, extra = {}) {
  const o = s.toObject ? s.toObject() : { ...s };
  o.modules = normalizeModules(o.modules);
  o.state = subscriptionState(o);
  return { ...o, ...extra };
}

async function revokeSessions(userIds) {
  const ids = Array.isArray(userIds) ? userIds : [userIds];
  await RefreshToken.updateMany({ userId: { $in: ids }, revokedAt: null }, { revokedAt: new Date() });
}

async function findSchoolBySlug(slug) {
  const school = await School.findOne({ slug: String(slug) });
  if (!school) throw new AppError("Institution not found", 404);
  return school;
}

/* ----------------------------------------------------------------- catalogs */

export function getCatalog() {
  return {
    modules: MODULE_KEYS.map((key) => ({ key, ...MODULES[key] })),
    institutionTypes: INSTITUTION_TYPES,
    plans: PLANS,
  };
}

/* ----------------------------------------------------------------- overview */

export async function getOverview() {
  const now = new Date();
  const in30 = new Date(Date.now() + 30 * 86_400_000);
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

  const [
    totalSchools,
    suspendedSchools,
    expiredSchools,
    expiringSoon,
    roleCounts,
    byType,
    byPlan,
    monthly,
    recentSchools,
    expiringList,
    recentActivity,
    topSchools,
    totalAdmins,
  ] = await Promise.all([
    School.countDocuments({}),
    School.countDocuments({ isActive: false }),
    School.countDocuments({ isActive: true, "subscription.validUntil": { $lt: now } }),
    School.countDocuments({ isActive: true, "subscription.validUntil": { $gte: now, $lte: in30 } }),
    User.aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]),
    School.aggregate([{ $group: { _id: "$institutionType", count: { $sum: 1 } } }]),
    School.aggregate([{ $group: { _id: "$subscription.plan", count: { $sum: 1 } } }]),
    School.aggregate([
      { $match: { createdAt: { $gte: sixMonthsAgo } } },
      { $group: { _id: { y: { $year: "$createdAt" }, m: { $month: "$createdAt" } }, count: { $sum: 1 } } },
    ]),
    School.find().sort({ createdAt: -1 }).limit(6).select("schoolName schoolCode slug institutionType isActive subscription createdAt"),
    School.find({ isActive: true, "subscription.validUntil": { $gte: now, $lte: in30 } })
      .sort({ "subscription.validUntil": 1 })
      .limit(6)
      .select("schoolName schoolCode slug subscription"),
    AuditLog.find().sort({ createdAt: -1 }).limit(8),
    Student.aggregate([
      { $group: { _id: "$schoolId", students: { $sum: 1 } } },
      { $sort: { students: -1 } },
      { $limit: 5 },
      { $lookup: { from: "schools", localField: "_id", foreignField: "_id", as: "school" } },
      { $unwind: "$school" },
      { $project: { students: 1, schoolName: "$school.schoolName", slug: "$school.slug", schoolCode: "$school.schoolCode" } },
    ]),
    User.countDocuments({ role: ROLES.SUPER_ADMIN }),
  ]);

  const roles = Object.fromEntries(roleCounts.map((r) => [r._id, r.count]));

  // Fill the last 6 months (including empty ones) for the growth chart.
  const growth = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const hit = monthly.find((x) => x._id.y === d.getFullYear() && x._id.m === d.getMonth() + 1);
    growth.push({
      label: d.toLocaleDateString("en-US", { month: "short" }),
      year: d.getFullYear(),
      count: hit ? hit.count : 0,
    });
  }

  return {
    totals: {
      schools: totalSchools,
      activeSchools: totalSchools - suspendedSchools,
      suspendedSchools,
      expiredSchools,
      expiringSoon,
      students: roles[ROLES.STUDENT] || 0,
      teachers: roles[ROLES.TEACHER] || 0,
      staff: roles[ROLES.STAFF] || 0,
      principals: roles[ROLES.SCHOOL] || 0,
      admins: totalAdmins,
      users: Object.values(roles).reduce((a, b) => a + b, 0),
    },
    byType: byType.map((x) => ({ key: x._id || "SCHOOL", count: x.count })),
    byPlan: byPlan.map((x) => ({ key: x._id || "TRIAL", count: x.count })),
    growth,
    recentSchools: recentSchools.map((s) => presentSchool(s)),
    expiring: expiringList.map((s) => presentSchool(s)),
    topSchools,
    recentActivity,
  };
}

/* ------------------------------------------------------------------ schools */

export async function previewCode({ name, type }) {
  if (!String(name || "").trim()) return { code: "" };
  return { code: await previewSchoolCode(name, type) };
}

export async function listSchools(q = {}) {
  const { page, limit, skip } = pageArgs(q);
  const filter = {};
  if (q.search) {
    const re = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ schoolName: re }, { schoolCode: re }, { emailDomain: re }, { city: re }];
  }
  if (q.type && INSTITUTION_TYPES.includes(q.type)) filter.institutionType = q.type;
  if (q.plan && PLANS.includes(q.plan)) filter["subscription.plan"] = q.plan;
  const now = new Date();
  if (q.status === "ACTIVE") {
    filter.isActive = true;
    filter.$and = [{ $or: [{ "subscription.validUntil": null }, { "subscription.validUntil": { $gte: now } }] }];
  } else if (q.status === "SUSPENDED") filter.isActive = false;
  else if (q.status === "EXPIRED") {
    filter.isActive = true;
    filter["subscription.validUntil"] = { $lt: now };
  }

  const [total, schools] = await Promise.all([
    School.countDocuments(filter),
    School.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("owner", "name email contactEmail lastLogin isActive"),
  ]);

  const ids = schools.map((s) => s._id);
  const [stu, tch] = await Promise.all([
    Student.aggregate([{ $match: { schoolId: { $in: ids } } }, { $group: { _id: "$schoolId", n: { $sum: 1 } } }]),
    Teacher.aggregate([{ $match: { schoolId: { $in: ids } } }, { $group: { _id: "$schoolId", n: { $sum: 1 } } }]),
  ]);
  const sMap = new Map(stu.map((x) => [String(x._id), x.n]));
  const tMap = new Map(tch.map((x) => [String(x._id), x.n]));

  return {
    items: schools.map((s) =>
      presentSchool(s, {
        counts: { students: sMap.get(String(s._id)) || 0, teachers: tMap.get(String(s._id)) || 0 },
      })
    ),
    ...meta(total, page, limit),
  };
}

export async function getSchoolDetail(slug) {
  const school = await findSchoolBySlug(slug);
  const owner = await User.findById(school.owner).select(
    "name email contactEmail lastLogin isActive mustChangePassword slug +passwordEnc"
  );
  const [students, teachers, staff, sections, activity] = await Promise.all([
    Student.countDocuments({ schoolId: school._id }),
    Teacher.countDocuments({ schoolId: school._id }),
    Staff.countDocuments({ schoolId: school._id }),
    Section.countDocuments({ schoolId: school._id, isActive: true }),
    AuditLog.find({ schoolId: school._id }).sort({ createdAt: -1 }).limit(8),
  ]);

  let principal = null;
  if (owner) {
    principal = {
      slug: owner.slug,
      name: owner.name,
      loginId: owner.email,
      contactEmail: owner.contactEmail,
      isActive: owner.isActive,
      lastLogin: owner.lastLogin,
      mustChangePassword: owner.mustChangePassword,
      // Only present while the principal has not chosen their own password.
      temporaryPassword: owner.mustChangePassword ? decryptCredential(owner.passwordEnc) : null,
    };
  }

  return {
    school: presentSchool(school),
    principal,
    counts: { students, teachers, staff, sections },
    activity,
  };
}

export async function createSchool(req, data) {
  if (await School.exists({ emailDomain: data.emailDomain })) throw new AppError("Email domain already registered", 400);

  const contactEmail = lc(data.principal.contactEmail);
  if (await User.exists({ contactEmail, role: ROLES.SCHOOL })) {
    throw new AppError("A principal with this contact email already exists.", 400);
  }

  const code = await generateSchoolCode(data.schoolName, data.institutionType);
  const defaults = await newSchoolDefaults();
  const sub = data.subscription || {};
  const validUntil = parseValidUntil(sub.validUntil);

  const nameParts = data.principal.name.trim().split(/\s+/);
  const firstName = nameParts[0];
  const lastName = nameParts.slice(1).join(" ") || "Principal";
  const tempPassword = generateTempPassword(12);
  const hashed = await hashPassword(tempPassword);
  const userSlug = await User.generateUniqueUserSlug();

  let user = null;
  for (let i = 0; i < 6; i++) {
    try {
      // eslint-disable-next-line no-await-in-loop
      user = await User.create({
        slug: userSlug,
        name: data.principal.name.trim(),
        email: generateLoginAlias(firstName, lastName, data.emailDomain),
        contactEmail,
        password: hashed,
        passwordEnc: encryptCredential(tempPassword),
        role: ROLES.SCHOOL,
        emailVerified: true, // the platform admin vouches for the principal
        mustChangePassword: true,
      });
      break;
    } catch (err) {
      if (err?.code === 11000 && i < 5 && /email/.test(JSON.stringify(err.keyPattern || {}))) continue;
      throw err;
    }
  }

  let school;
  try {
    school = await School.create({
      slug: await School.generateUniqueSchoolSlug(),
      schoolName: data.schoolName,
      schoolCode: code,
      emailDomain: data.emailDomain,
      phone: data.phone || "",
      address: data.address || "",
      city: data.city || "",
      state: data.state || "",
      country: data.country || "",
      website: data.website || "",
      institutionType: data.institutionType || "SCHOOL",
      owner: user._id,
      createdBy: req.user._id,
      adminNotes: data.adminNotes || "",
      modules: normalizeModules({ ...defaults.modules, ...(data.modules || {}) }),
      subscription: {
        plan: sub.plan || defaults.subscription.plan,
        validUntil: sub.validUntil !== undefined ? validUntil : defaults.subscription.validUntil,
        maxStudents: sub.maxStudents ?? defaults.subscription.maxStudents,
        maxTeachers: sub.maxTeachers ?? defaults.subscription.maxTeachers,
      },
    });
    user.schoolId = school._id;
    await user.save();
  } catch (err) {
    await User.findByIdAndDelete(user._id).catch(() => {});
    if (school) await School.findByIdAndDelete(school._id).catch(() => {});
    throw err;
  }

  const info = await sendWelcomeEmail({
    to: user.contactEmail,
    name: user.name,
    role: "Principal",
    alias: user.email,
    tempPassword,
    loginUrl: `${env.FRONTEND_URL}/login`,
  });

  await logAudit(req, "school.create", { type: "school", id: school.slug, label: school.schoolName, schoolId: school._id }, {
    code: school.schoolCode,
    type: school.institutionType,
    plan: school.subscription.plan,
  });

  return {
    school: presentSchool(school),
    principal: {
      name: user.name,
      loginId: user.email,
      contactEmail: user.contactEmail,
      temporaryPassword: tempPassword,
    },
    emailSent: !!info,
  };
}

export async function updateSchool(req, slug, patch) {
  const school = await findSchoolBySlug(slug);
  const plain = ["schoolName", "phone", "address", "city", "state", "country", "website", "logo", "institutionType", "adminNotes"];
  for (const k of plain) if (k in patch) school[k] = patch[k];

  if (patch.subscription) {
    const s = patch.subscription;
    if (s.plan) school.subscription.plan = s.plan;
    if (s.validUntil !== undefined) school.subscription.validUntil = parseValidUntil(s.validUntil);
    if (s.maxStudents !== undefined) school.subscription.maxStudents = s.maxStudents;
    if (s.maxTeachers !== undefined) school.subscription.maxTeachers = s.maxTeachers;
    school.markModified("subscription");
  }
  if (patch.modules) {
    school.modules = normalizeModules({ ...normalizeModules(school.modules), ...patch.modules });
    school.markModified("modules");
  }
  await school.save();

  await logAudit(req, "school.update", { type: "school", id: school.slug, label: school.schoolName, schoolId: school._id }, {
    fields: Object.keys(patch),
  });
  return presentSchool(school);
}

export async function setSchoolStatus(req, slug, active, reason = "") {
  const school = await findSchoolBySlug(slug);
  school.isActive = !!active;
  school.suspendedReason = active ? "" : reason;
  await school.save();
  if (!active) {
    const ids = (await User.find({ schoolId: school._id }).select("_id")).map((u) => u._id);
    await revokeSessions(ids); // sign everyone out immediately
  }
  await logAudit(req, active ? "school.activate" : "school.suspend", { type: "school", id: school.slug, label: school.schoolName, schoolId: school._id }, reason ? { reason } : {});
  return presentSchool(school);
}

export async function deleteSchool(req, slug, confirmCode) {
  const school = await findSchoolBySlug(slug);
  if (school.isActive) throw new AppError("Suspend the institution before deleting it.", 400);
  if (String(confirmCode || "").trim().toUpperCase() !== school.schoolCode) {
    throw new AppError("School code does not match. Nothing was deleted.", 400);
  }

  const userIds = (await User.find({ schoolId: school._id }).select("_id")).map((u) => u._id);
  await RefreshToken.deleteMany({ userId: { $in: userIds } });

  // Every collection that carries a schoolId is wiped (future models included).
  const skip = new Set(["User", "School", "AuditLog", "RefreshToken", "PlatformSettings"]);
  const wiped = {};
  for (const name of mongoose.modelNames()) {
    if (skip.has(name)) continue;
    const M = mongoose.model(name);
    // Most collections use `schoolId`; the events collection uses `school`.
    const field = M.schema.path("schoolId") ? "schoolId" : M.schema.path("school") ? "school" : null;
    if (field) {
      // eslint-disable-next-line no-await-in-loop
      const r = await M.deleteMany({ [field]: school._id });
      if (r.deletedCount) wiped[name] = r.deletedCount;
    }
  }
  await User.deleteMany({ schoolId: school._id });
  await School.deleteOne({ _id: school._id });

  await logAudit(req, "school.delete", { type: "school", id: school.slug, label: school.schoolName }, { code: school.schoolCode, users: userIds.length, wiped });
  return { message: `${school.schoolName} and all its data were permanently deleted.` };
}

/* --------------------------------------------------------------- principals */

async function issueTempPassword(user, { vault = true } = {}) {
  const temp = generateTempPassword(12);
  await User.findByIdAndUpdate(user._id, {
    password: await hashPassword(temp),
    passwordEnc: vault ? encryptCredential(temp) : null,
    mustChangePassword: true,
    resetPasswordTokenHash: null,
    resetPasswordExpires: null,
  });
  await revokeSessions(user._id);
  return temp;
}

export async function resetPrincipalPassword(req, slug) {
  const school = await findSchoolBySlug(slug);
  const owner = await User.findById(school.owner);
  if (!owner) throw new AppError("Principal account not found", 404);
  const temporaryPassword = await issueTempPassword(owner);
  await logAudit(req, "principal.reset_password", { type: "user", id: owner.slug, label: owner.name, schoolId: school._id });
  return { loginId: owner.email, temporaryPassword };
}

export async function updatePrincipal(req, slug, patch) {
  const school = await findSchoolBySlug(slug);
  const owner = await User.findById(school.owner);
  if (!owner) throw new AppError("Principal account not found", 404);
  if (patch.name) owner.name = patch.name;
  if (patch.contactEmail) {
    const email = lc(patch.contactEmail);
    if (await User.exists({ contactEmail: email, role: ROLES.SCHOOL, _id: { $ne: owner._id } })) {
      throw new AppError("Another principal already uses this contact email.", 400);
    }
    owner.contactEmail = email;
  }
  await owner.save();
  await logAudit(req, "principal.update", { type: "user", id: owner.slug, label: owner.name, schoolId: school._id }, { fields: Object.keys(patch) });
  return { name: owner.name, contactEmail: owner.contactEmail, loginId: owner.email };
}

/* -------------------------------------------------------------------- users */

export async function listUsers(q = {}) {
  const { page, limit, skip } = pageArgs(q);
  const filter = {};
  if (q.role && Object.values(ROLES).includes(q.role)) filter.role = q.role;
  if (q.status === "ACTIVE") filter.isActive = true;
  if (q.status === "INACTIVE") filter.isActive = false;
  if (q.school) {
    const sc = await School.findOne({ slug: String(q.school) }).select("_id");
    filter.schoolId = sc ? sc._id : null;
  }
  if (q.search) {
    const re = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ name: re }, { email: re }, { contactEmail: re }];
  }
  const [total, users] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .select("name email contactEmail role isActive slug lastLogin createdAt mustChangePassword schoolId")
      .populate("schoolId", "schoolName schoolCode slug"),
  ]);
  return {
    items: users.map((u) => {
      const o = u.toObject();
      o.school = o.schoolId || null;
      delete o.schoolId;
      return o;
    }),
    ...meta(total, page, limit),
  };
}

async function findUserBySlug(slug) {
  const user = await User.findOne({ slug: String(slug) });
  if (!user) throw new AppError("User not found", 404);
  return user;
}

export async function setUserStatus(req, slug, active) {
  const user = await findUserBySlug(slug);
  if (String(user._id) === String(req.user._id)) {
    throw new AppError("You cannot change your own status.", 400);
  }
  if (!active && user.role === ROLES.SUPER_ADMIN) {
    const others = await User.countDocuments({ role: ROLES.SUPER_ADMIN, isActive: true, _id: { $ne: user._id } });
    if (others === 0) throw new AppError("At least one active platform admin must remain.", 400);
  }
  user.isActive = !!active;
  await user.save();
  if (!active) await revokeSessions(user._id);
  await logAudit(req, active ? "user.activate" : "user.deactivate", { type: "user", id: user.slug, label: `${user.name} (${user.role})`, schoolId: user.schoolId || null });
  return { slug: user.slug, isActive: user.isActive };
}

export async function resetUserPassword(req, slug) {
  const user = await findUserBySlug(slug);
  if (user.role === ROLES.SUPER_ADMIN && String(user._id) !== String(req.user._id)) {
    // Allowed, but only returned to the acting admin and never vaulted.
  }
  const temporaryPassword = await issueTempPassword(user, { vault: user.role !== ROLES.SUPER_ADMIN });
  await logAudit(req, "user.reset_password", { type: "user", id: user.slug, label: `${user.name} (${user.role})`, schoolId: user.schoolId || null });
  return { loginId: user.email, temporaryPassword };
}

/* ------------------------------------------------------------------- admins */

export async function listAdmins() {
  const admins = await User.find({ role: ROLES.SUPER_ADMIN })
    .sort({ createdAt: 1 })
    .select("name email contactEmail isActive slug lastLogin createdAt mustChangePassword");
  return { items: admins };
}

export async function createAdmin(req, { name, email }) {
  const addr = lc(email);
  if (await User.exists({ $or: [{ email: addr }, { contactEmail: addr }] })) {
    throw new AppError("A user with this e-mail already exists.", 400);
  }
  const temp = generateTempPassword(12);
  const user = await User.create({
    slug: await User.generateUniqueUserSlug(),
    name: name.trim(),
    email: addr,
    contactEmail: addr,
    password: await hashPassword(temp),
    role: ROLES.SUPER_ADMIN,
    emailVerified: true,
    mustChangePassword: true,
  });
  const info = await sendWelcomeEmail({
    to: user.contactEmail,
    name: user.name,
    role: "Platform Admin",
    alias: user.email,
    tempPassword: temp,
    loginUrl: `${env.FRONTEND_URL}/login`,
  });
  await logAudit(req, "admin.create", { type: "user", id: user.slug, label: user.name });
  return { slug: user.slug, name: user.name, loginId: user.email, temporaryPassword: temp, emailSent: !!info };
}

/* ----------------------------------------------------------------- settings */

export async function getSettings() {
  const s = await getPlatformSettings({ fresh: true });
  const o = s.toObject();
  o.defaultModules = normalizeModules(o.defaultModules);
  return o;
}

export async function updateSettings(req, patch) {
  const s = await getPlatformSettings({ fresh: true });
  const simple = ["platformName", "tagline", "supportEmail", "supportPhone", "allowPublicSchoolRegistration", "maintenanceMode", "maintenanceMessage"];
  for (const k of simple) if (k in patch) s[k] = patch[k];
  if (patch.defaultModules) {
    s.defaultModules = normalizeModules({ ...normalizeModules(s.defaultModules), ...patch.defaultModules });
    s.markModified("defaultModules");
  }
  if (patch.defaultSubscription) {
    Object.assign(s.defaultSubscription, patch.defaultSubscription);
    s.markModified("defaultSubscription");
  }
  s.updatedBy = req.user._id;
  await s.save();
  invalidatePlatformSettings();
  await logAudit(req, "settings.update", { type: "settings", id: "platform", label: "Platform settings" }, { fields: Object.keys(patch) });
  return getSettings();
}

/* -------------------------------------------------------------------- audit */

export async function listAudit(q = {}) {
  const { page, limit, skip } = pageArgs(q, 25);
  const filter = {};
  if (q.action) filter.action = new RegExp(`^${escapeRegex(q.action)}`);
  if (q.school) {
    const sc = await School.findOne({ slug: String(q.school) }).select("_id");
    filter.schoolId = sc ? sc._id : null;
  }
  if (q.search) {
    const re = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ actorName: re }, { targetLabel: re }, { action: re }];
  }
  const [total, items] = await Promise.all([
    AuditLog.countDocuments(filter),
    AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
  ]);
  return { items, ...meta(total, page, limit) };
}

export { PlatformSettings };
