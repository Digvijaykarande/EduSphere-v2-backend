import AppError from "../utils/AppError.js";
import { hashPassword } from "../lib/bcrypt.js";
import { sendVerificationEmail } from "../utils/email.js";
import { hashToken, generateRawToken } from "../utils/tokens.js";
import { generateLoginAlias, generateTempPassword } from "../utils/loginAlias.js";
import { encryptCredential, decryptCredential } from "../utils/credentialVault.js";
import env from "../config/env.js";
import User from "../models/User.js";
import School from "../models/School.js";
import Teacher from "../models/Teacher.js";
import Student from "../models/Student.js";
import Staff from "../models/Staff.js";
import Section from "../models/Section.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import TimetableSlot from "../models/TimetableSlot.js";
import Attendance from "../models/Attendance.js";
import AssignmentSubmission from "../models/AssignmentSubmission.js";
import StudyDiaryEntry from "../models/StudyDiaryEntry.js";
import ExamResult from "../models/ExamResult.js";
import PerformanceEvent from "../models/PerformanceEvent.js";
import PerformanceRequest from "../models/PerformanceRequest.js";
import TeacherFeedback from "../models/TeacherFeedback.js";
import LeaveRequest from "../models/LeaveRequest.js";
import RefreshToken from "../models/RefreshToken.js";
<<<<<<< HEAD
import { ROLES, PERMISSION_KEYS } from "../models/constants.js";
import { hasPermission } from "../middleware/permission.middleware.js";
import { nextEmployeeId } from "./idGenerator.service.js";
=======
import { ROLES, STAFF_TYPES } from "../models/constants.js";
>>>>>>> 698c565fe4e1c9d358d10a72dc9aa467febb9d87
import { createRoleProfile, findSectionFor } from "./roleProfile.service.js";

/* ===========================
   Helpers
=========================== */

const schoolIdOf = (v) => v?._id || v;
const lc = (v) => String(v || "").trim().toLowerCase();

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const MIN_EMPLOYEE_NUMBER = 102; // EMP-101 is reserved for the director

function parseEmpNumber(empId) {
  const m = String(empId || "").trim().match(/^EMP[-_]?0*(\d+)$/i);
  return m ? Number(m[1]) : null;
}

async function generateNextEmployeeId(schoolId) {
  const [teachers, staff] = await Promise.all([
    Teacher.find({ schoolId }).select("employeeId").lean(),
    Staff.find({ schoolId }).select("employeeId").lean(),
  ]);

  let maxNum = MIN_EMPLOYEE_NUMBER - 1;
  for (const doc of [...teachers, ...staff]) {
    const num = parseEmpNumber(doc?.employeeId);
    if (num !== null && num > maxNum) {
      maxNum = num;
    }
  }

  let candidateNum = Math.max(MIN_EMPLOYEE_NUMBER, maxNum + 1);
  while (true) {
    const candidateId = `EMP-${candidateNum}`;
    // eslint-disable-next-line no-await-in-loop
    const [inTeacher, inStaff] = await Promise.all([
      Teacher.exists({ schoolId, employeeId: candidateId }),
      Staff.exists({ schoolId, employeeId: candidateId }),
    ]);
    if (!inTeacher && !inStaff) return candidateId;
    candidateNum += 1;
  }
}

function verificationTtlMs() {
  const m = String(env.EMAIL_VERIFICATION_TTL || "24h").match(/^(\d+)\s*([smhd])$/);
  if (!m) return 24 * 60 * 60 * 1000;
  const mult = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2]];
  return Number(m[1]) * mult;
}

async function paginate(query, { page = 1, limit = 25 } = {}) {
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 25));
  const total = await query.model.countDocuments(query.getFilter());
  const items = await query.skip((safePage - 1) * safeLimit).limit(safeLimit);
  return {
    items,
    page: safePage,
    limit: safeLimit,
    total,
    totalPages: Math.ceil(total / safeLimit),
  };
}

/** The acting teacher's own Teacher profile (null for non-teachers). */
async function actorTeacher(actor) {
  // A teacher the principal trusted with MANAGE_ACCOUNTS works school-wide,
  // exactly like the principal - no per-class scoping.
  if (actor.role !== ROLES.TEACHER || hasPermission(actor, "MANAGE_ACCOUNTS")) return null;
  const t = await Teacher.findOne({ userId: actor._id, schoolId: schoolIdOf(actor.schoolId) });
  if (!t) throw new AppError("Teacher profile not found", 403);
  return t;
}

/**
 * Which students may the actor see / manage?
 *   - SCHOOL / SUPER_ADMIN: every student of the school
 *   - TEACHER: students assigned to them, plus the students of every section
 *     where they are the class teacher ("assigned faculty")
 */
async function studentScopeFilter(actor) {
  const schoolId = schoolIdOf(actor.schoolId);
  const filter = { schoolId };
  const teacher = await actorTeacher(actor);
  if (teacher) {
    const mySections = await Section.find({
      schoolId,
      classTeacherId: teacher._id,
      isActive: true,
    }).select("_id");
    filter.$or = [
      { assignedTeacherId: teacher._id },
      { sectionId: { $in: mySections.map((s) => s._id) } },
    ];
  }
  return { filter, teacher };
}

/** Principal, or anyone the principal delegated MANAGE_ACCOUNTS to. */
function assertPrincipal(actor) {
  if (!hasPermission(actor, "MANAGE_ACCOUNTS")) {
    throw new AppError("You do not have permission to manage teacher and staff accounts.", 403);
  }
}

function assertIsPrincipal(actor) {
  if (actor.role !== ROLES.SCHOOL) throw new AppError("Only the principal can do this.", 403);
}

/** Public shape of a listed account: password vault decrypted, secrets stripped. */
function presentAccount(doc) {
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  const u = obj.userId && typeof obj.userId === "object" ? obj.userId : null;
  if (u) {
    obj.temporaryPassword = decryptCredential(u.passwordEnc);
    obj.contactEmail = u.contactEmail || obj.parentEmail || "";
    obj.permissions = u.permissions || [];
    obj.loginId = u.email;
    delete u.passwordEnc;
  } else {
    obj.temporaryPassword = null;
  }
  return obj;
}

const USER_FIELDS = "name email contactEmail role isActive mustChangePassword slug permissions +passwordEnc";

/* ===========================
   Provisioning (shared)
=========================== */

/**
 * Create a User + role profile in one go. The profile is created
 * immediately (not on e-mail verification) so the account shows up in the
 * principal's lists, in sections and in rosters straight away, and so
 * duplicate employee IDs / roll numbers are rejected up-front instead of
 * failing silently later.
 */
async function provisionAccount({ actor, role, roleModel, data, profileFields, dupCheck, permissions = [] }) {
  const schoolId = schoolIdOf(actor.schoolId);
  if (!schoolId) throw new AppError("Your account is not linked to a school.", 400);

  const school = await School.findById(schoolId).select("emailDomain isActive subscription");
  if (!school || school.isActive === false) throw new AppError("School not found or inactive.", 404);

  // Plan limits set by the platform admin (0 = unlimited).
  const limits = school.subscription || {};
  if (roleModel === "Student" && limits.maxStudents > 0) {
    if ((await Student.countDocuments({ schoolId })) >= limits.maxStudents) {
      throw new AppError(
        `Student limit reached for your plan (${limits.maxStudents}). Contact the platform administrator to upgrade.`,
        403
      );
    }
  }
  if (roleModel === "Teacher" && limits.maxTeachers > 0) {
    if ((await Teacher.countDocuments({ schoolId })) >= limits.maxTeachers) {
      throw new AppError(
        `Teacher limit reached for your plan (${limits.maxTeachers}). Contact the platform administrator to upgrade.`,
        403
      );
    }
  }

  const contactEmail = lc(data.contactEmail);
  const existing = await User.findOne({ contactEmail, schoolId });
  if (existing) {
    throw new AppError("A user with this contact email already exists in your school.", 400);
  }
  if (dupCheck) await dupCheck(schoolId);

  const tempPassword = generateTempPassword(12);
  const hashedPassword = await hashPassword(tempPassword);
  const userSlug = await User.generateUniqueUserSlug();
  const fullName = `${data.firstName} ${data.lastName}`.trim();
  const verificationRaw = generateRawToken();

  let user = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const alias = generateLoginAlias(data.firstName, data.lastName, school.emailDomain);
    try {
      // eslint-disable-next-line no-await-in-loop
      user = await User.create({
        slug: userSlug,
        name: fullName,
        email: alias,
        contactEmail,
        password: hashedPassword,
        passwordEnc: encryptCredential(tempPassword),
        role,
        schoolId,
        emailVerified: false,
        mustChangePassword: true,
        permissions,
        verificationToken: hashToken(verificationRaw),
        verificationExpires: new Date(Date.now() + verificationTtlMs()),
      });
      break;
    } catch (err) {
      if (err && err.code === 11000 && attempt < 5 && /email/.test(JSON.stringify(err.keyPattern || {}))) continue;
      throw err;
    }
  }

  let profile;
  try {
    profile = await createRoleProfile(user, { roleModel, schoolId, ...profileFields });
  } catch (err) {
    await User.findByIdAndDelete(user._id).catch(() => { });
    throw err;
  }
  user.roleProfileId = profile._id;
  user.roleProfileModel = roleModel;
  await user.save();

  // E-mail is best-effort: a down/blocked SMTP server must not make the
  // account creation "fail" (the account already exists and the principal
  // can read the credentials from the credentials table).
  let emailSent = true;
  let emailError = null;
  try {
    await sendVerificationEmail({
      to: user.contactEmail,
      name: fullName,
      role: roleModel === "Staff" ? "Staff" : roleModel,
      verifyUrl: `${env.FRONTEND_URL}/verify-email?token=${verificationRaw}&id=${user._id}`,
    });
  } catch (err) {
    emailSent = false;
    emailError = err.message;
    console.error(`Invite e-mail to ${user.contactEmail} failed: ${err.message}`);
  }

  return {
    slug: user.slug,
    alias: user.email,
    contactEmail: user.contactEmail,
    temporaryPassword: tempPassword,
    employeeId: profile.employeeId || null,
    rollNumber: profile.rollNumber || null,
    status: emailSent ? "pending_verification" : "created_email_not_sent",
    emailSent,
    ...(emailError ? { emailError } : {}),
    userId: user._id,
  };
}

/** Only the principal may hand out authorities, and only known ones. */
function grantable(actor, requested) {
  if (actor.role !== ROLES.SCHOOL) return [];
  return [...new Set((requested || []).filter((p) => PERMISSION_KEYS.includes(p)))];
}

export async function createTeacherAccount(actor, data) {
  assertPrincipal(actor);
<<<<<<< HEAD
  const employeeId = await nextEmployeeId(schoolIdOf(actor.schoolId), "teacher");
=======
  const schoolId = schoolIdOf(actor.schoolId);
  const explicitEmpId = data.employeeId?.trim() || undefined;
  const employeeId = explicitEmpId || (await generateNextEmployeeId(schoolId));

>>>>>>> 698c565fe4e1c9d358d10a72dc9aa467febb9d87
  return provisionAccount({
    actor,
    role: ROLES.TEACHER,
    roleModel: "Teacher",
    data,
<<<<<<< HEAD
    permissions: grantable(actor, data.permissions),
=======
    dupCheck: async (sid) => {
      const [inTeacher, inStaff] = await Promise.all([
        Teacher.exists({ schoolId: sid, employeeId }),
        Staff.exists({ schoolId: sid, employeeId }),
      ]);
      if (inTeacher || inStaff) {
        throw new AppError(`Employee ID "${employeeId}" is already used by another employee.`, 400);
      }
    },
>>>>>>> 698c565fe4e1c9d358d10a72dc9aa467febb9d87
    profileFields: {
      firstName: data.firstName,
      lastName: data.lastName,
      gender: data.gender,
      phone: data.phone || "",
      qualification: data.qualification || "",
      experience: Number(data.experience) || 0,
      subjects: data.subjects || [],
<<<<<<< HEAD
=======
      department: data.department || "",
>>>>>>> 698c565fe4e1c9d358d10a72dc9aa467febb9d87
      employeeId,
    },
  });
}

export async function createStudentAccount(actor, data) {
  const schoolId = schoolIdOf(actor.schoolId);
  const teacher = await actorTeacher(actor);

  // Faculty can only enrol into a section they are class teacher of.
  if (teacher) {
    const section = await findSectionFor(schoolId, data.gradeClass, data.section);
    if (!section || String(section.classTeacherId) !== String(teacher._id)) {
      throw new AppError("You can only add students to a class where you are the class teacher.", 403);
    }
  }

  let assignedTeacherId = data.assignedTeacherId || null;
  if (teacher && !assignedTeacherId) assignedTeacherId = teacher._id;
  if (assignedTeacherId) {
    const t = await Teacher.findOne({ _id: assignedTeacherId, schoolId });
    if (!t) throw new AppError("assignedTeacherId does not belong to your school", 400);
    if (teacher && String(t._id) !== String(teacher._id)) {
      throw new AppError("Faculty can only assign students to themselves.", 403);
    }
  }

  const fatherName = data.fatherName ?? data.middleName ?? "";

  return provisionAccount({
    actor,
    role: ROLES.STUDENT,
    roleModel: "Student",
    data,
    dupCheck: async (sid) => {
      if (await Student.exists({ schoolId: sid, rollNumber: data.rollNumber })) {
        throw new AppError(`Roll number "${data.rollNumber}" is already used by another student.`, 400);
      }
    },
    profileFields: {
      firstName: data.firstName,
      fatherName,
      middleName: fatherName,
      lastName: data.lastName,
      motherName: data.motherName || "",
      gender: data.gender,
      dateOfBirth: data.dateOfBirth,
      gradeClass: data.gradeClass,
      section: data.section || "A",
      parentName: data.parentName || "",
      contactEmail: lc(data.contactEmail),
      parentPhone: data.parentPhone || "",
      address: data.address || "",
      rollNumber: data.rollNumber,
      assignedTeacherId,
    },
  });
}

export async function createStaffAccount(actor, data) {
  assertPrincipal(actor);
<<<<<<< HEAD
  const employeeId = await nextEmployeeId(schoolIdOf(actor.schoolId), "staff");
=======
  const schoolId = schoolIdOf(actor.schoolId);
  const explicitEmpId = data.employeeId?.trim() || undefined;
  const employeeId = explicitEmpId || (await generateNextEmployeeId(schoolId));
  const staffType = data.staffType || STAFF_TYPES.OTHER;

>>>>>>> 698c565fe4e1c9d358d10a72dc9aa467febb9d87
  return provisionAccount({
    actor,
    role: ROLES.STAFF,
    roleModel: "Staff",
    data,
<<<<<<< HEAD
    permissions: grantable(actor, data.permissions),
=======
    dupCheck: async (sid) => {
      const [inTeacher, inStaff] = await Promise.all([
        Teacher.exists({ schoolId: sid, employeeId }),
        Staff.exists({ schoolId: sid, employeeId }),
      ]);
      if (inTeacher || inStaff) {
        throw new AppError(`Employee ID "${employeeId}" is already used by another employee.`, 400);
      }
    },
>>>>>>> 698c565fe4e1c9d358d10a72dc9aa467febb9d87
    profileFields: {
      firstName: data.firstName,
      lastName: data.lastName,
      gender: data.gender,
      phone: data.phone || "",
      qualification: data.qualification || "",
      experience: Number(data.experience) || 0,
      staffType,
      customTitle: data.customTitle || "",
      department: data.department || "",
      employeeId,
    },
  });
}

/* ===========================
   Listing (with password reveal)
=========================== */

export async function getSchoolTeachers(actor, { search, page, limit } = {}) {
  // Faculty have no business reading other teachers' credentials: return an
  // empty list (not a 403) so the shared accounts screen simply shows nothing.
  if (actor.role === ROLES.TEACHER && !hasPermission(actor, "MANAGE_ACCOUNTS")) {
    return { items: [], page: 1, limit: 25, total: 0, totalPages: 0 };
  }
  const filter = { schoolId: schoolIdOf(actor.schoolId) };
  if (search) {
    const re = new RegExp(escapeRegex(String(search).slice(0, 100)), "i");
    filter.$or = [{ firstName: re }, { lastName: re }, { employeeId: re }];
  }
  const result = await paginate(
    Teacher.find(filter).populate("userId", USER_FIELDS).sort({ createdAt: -1 }),
    { page, limit }
  );
  result.items = result.items.map(presentAccount);
  return result;
}

export async function getSchoolStudents(actor, { search, page, limit } = {}) {
  const { filter } = await studentScopeFilter(actor);
  if (search) {
    const re = new RegExp(escapeRegex(String(search).slice(0, 100)), "i");
    const searchOr = [{ firstName: re }, { lastName: re }, { rollNumber: re }];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
      delete filter.$or;
    } else {
      filter.$or = searchOr;
    }
  }
  const result = await paginate(
    Student.find(filter)
      .populate("userId", USER_FIELDS)
      .populate("assignedTeacherId", "firstName lastName employeeId slug")
      .sort({ createdAt: -1 }),
    { page, limit }
  );
  result.items = result.items.map(presentAccount);
  return result;
}

export async function getSchoolStaff(actor, { search, page, limit, staffType } = {}) {
  if (actor.role === ROLES.TEACHER && !hasPermission(actor, "MANAGE_ACCOUNTS")) {
    return { items: [], page: 1, limit: 25, total: 0, totalPages: 0 };
  }
  const filter = { schoolId: schoolIdOf(actor.schoolId) };
  if (staffType) filter.staffType = String(staffType);
  if (search) {
    const re = new RegExp(escapeRegex(String(search).slice(0, 100)), "i");
    filter.$or = [{ firstName: re }, { lastName: re }, { employeeId: re }];
  }
  const result = await paginate(
    Staff.find(filter).populate("userId", USER_FIELDS).sort({ createdAt: -1 }),
    { page, limit }
  );
  result.items = result.items.map(presentAccount);
  return result;
}

/* ===========================
   Password reset by the principal / assigned faculty
=========================== */

/**
 * Issue a NEW temporary password for an account the actor manages, store it
 * in the vault so it can be shown/exported, force a change on next login and
 * sign the user out everywhere. Returns the plain temporary password once.
 */
export async function resetAccountPassword(actor, kind, slug) {
  const schoolId = schoolIdOf(actor.schoolId);
  let profile;
  if (kind === "student") {
    const { filter } = await studentScopeFilter(actor);
    profile = await Student.findOne({ ...filter, slug });
  } else {
    assertPrincipal(actor);
    const Model = kind === "teacher" ? Teacher : Staff;
    profile = await Model.findOne({ slug, schoolId });
  }
  if (!profile) throw new AppError("Account not found", 404);

  const tempPassword = generateTempPassword(12);
  await User.findByIdAndUpdate(profile.userId, {
    password: await hashPassword(tempPassword),
    passwordEnc: encryptCredential(tempPassword),
    mustChangePassword: true,
    resetPasswordTokenHash: null,
    resetPasswordExpires: null,
  });
  await RefreshToken.updateMany({ userId: profile.userId, revokedAt: null }, { revokedAt: new Date() });
  return { temporaryPassword: tempPassword };
}

/* ===========================
   Update
=========================== */

async function syncUserActive(userId, status) {
  if (!status) return;
  const active = status === "ACTIVE";
  await User.findByIdAndUpdate(userId, { isActive: active });
  if (!active) {
    await RefreshToken.updateMany({ userId, revokedAt: null }, { revokedAt: new Date() });
  }
}

async function applyContactEmail(schoolId, userId, newEmail) {
  const email = lc(newEmail);
  const clash = await User.findOne({ contactEmail: email, schoolId, _id: { $ne: userId } });
  if (clash) throw new AppError("A user with this contact email already exists in your school.", 400);
  await User.findByIdAndUpdate(userId, { contactEmail: email });
  return email;
}

export async function updateTeacherAccount(actor, slug, patch) {
  assertPrincipal(actor);
  const schoolId = schoolIdOf(actor.schoolId);
  const teacher = await Teacher.findOne({ slug, schoolId });
  if (!teacher) throw new AppError("Teacher not found", 404);

  const allowed = ["firstName", "lastName", "gender", "phone", "qualification", "experience", "subjects", "status"];
  for (const k of allowed) if (k in patch) teacher[k] = patch[k];
  await teacher.save();

  if (patch.contactEmail) await applyContactEmail(schoolId, teacher.userId, patch.contactEmail);
  if (patch.firstName || patch.lastName) {
    await User.findByIdAndUpdate(teacher.userId, { name: `${teacher.firstName} ${teacher.lastName}`.trim() });
  }
  await syncUserActive(teacher.userId, patch.status);
  return teacher;
}

export async function updateStudentAccount(actor, slug, patch) {
  const schoolId = schoolIdOf(actor.schoolId);
  const { filter, teacher: actingTeacher } = await studentScopeFilter(actor);
  const student = await Student.findOne({ ...filter, slug });
  if (!student) throw new AppError("Student not found", 404);

  if (patch.assignedTeacherId) {
    if (actingTeacher) throw new AppError("Only the principal can reassign a student's faculty.", 403);
    const t = await Teacher.findOne({ _id: patch.assignedTeacherId, schoolId });
    if (!t) throw new AppError("assignedTeacherId does not belong to your school", 400);
  }
  if (actingTeacher && ("gradeClass" in patch || "section" in patch || "rollNumber" in patch)) {
    throw new AppError("Only the principal can change a student's class, section or roll number.", 403);
  }
  if (patch.rollNumber && patch.rollNumber !== student.rollNumber) {
    if (await Student.exists({ schoolId, rollNumber: patch.rollNumber, _id: { $ne: student._id } })) {
      throw new AppError(`Roll number "${patch.rollNumber}" is already used by another student.`, 400);
    }
  }

  const allowed = [
    "firstName", "fatherName", "middleName", "lastName", "motherName", "gradeClass", "section",
    "gender", "dateOfBirth", "parentName", "parentPhone", "address",
    "assignedTeacherId", "status", "rollNumber",
  ];
  for (const k of allowed) if (k in patch) student[k] = patch[k];
  if ("fatherName" in patch && !("middleName" in patch)) student.middleName = patch.fatherName;
  if ("middleName" in patch && !("fatherName" in patch)) student.fatherName = patch.middleName;

  // Keep Section linkage (the source of truth for rosters/attendance) in
  // step with the class/section labels.
  if ("gradeClass" in patch || "section" in patch) {
    const section = await findSectionFor(schoolId, student.gradeClass, student.section);
    student.sectionId = section ? section._id : null;
    if (section) {
      student.gradeClass = section.gradeClass;
      student.section = section.section;
    }
  }
  if (patch.contactEmail) {
    student.parentEmail = await applyContactEmail(schoolId, student.userId, patch.contactEmail);
  }
  await student.save();

  if (patch.firstName || patch.lastName) {
    await User.findByIdAndUpdate(student.userId, { name: `${student.firstName} ${student.lastName}`.trim() });
  }
  await syncUserActive(student.userId, patch.status);
  return student;
}

export async function updateStaffAccount(actor, slug, patch) {
  assertPrincipal(actor);
  const schoolId = schoolIdOf(actor.schoolId);
  const staff = await Staff.findOne({ slug, schoolId });
  if (!staff) throw new AppError("Staff member not found", 404);

  const allowed = [
    "firstName", "lastName", "gender", "phone", "qualification", "experience",
    "staffType", "customTitle", "department", "status",
  ];
  for (const k of allowed) if (k in patch) staff[k] = patch[k];
  await staff.save();

  if (patch.contactEmail) await applyContactEmail(schoolId, staff.userId, patch.contactEmail);
  if (patch.firstName || patch.lastName) {
    await User.findByIdAndUpdate(staff.userId, { name: `${staff.firstName} ${staff.lastName}`.trim() });
  }
  await syncUserActive(staff.userId, patch.status);
  return staff;
}

/* ===========================
   Delete (with cleanup so nothing is left dangling)
=========================== */

export async function removeStaffAccount(actor, slug) {
  assertIsPrincipal(actor);
  const staff = await Staff.findOne({ slug, schoolId: schoolIdOf(actor.schoolId) });
  if (!staff) throw new AppError("Staff member not found", 404);
  await Staff.findByIdAndDelete(staff._id);
  await RefreshToken.deleteMany({ userId: staff.userId });
  await User.findByIdAndDelete(staff.userId);
  return { message: "Staff account deleted successfully." };
}

export async function removeTeacherAccount(actor, slug) {
  assertIsPrincipal(actor);
  const schoolId = schoolIdOf(actor.schoolId);
  const teacher = await Teacher.findOne({ slug, schoolId });
  if (!teacher) throw new AppError("Teacher not found", 404);

  // Section.classTeacherId is required: refuse instead of leaving a section
  // pointing at a teacher that no longer exists.
  const ledSections = await Section.find({ schoolId, classTeacherId: teacher._id, isActive: true }).select("gradeClass section");
  if (ledSections.length > 0) {
    const names = ledSections.map((s) => `${s.gradeClass}-${s.section}`).join(", ");
    throw new AppError(
      `Cannot delete: this teacher is the class teacher of ${names}. Assign another class teacher first.`,
      400
    );
  }

  await Student.updateMany({ assignedTeacherId: teacher._id }, { $set: { assignedTeacherId: null } });
  await TeacherAssignment.deleteMany({ teacherId: teacher._id });
  await TimetableSlot.deleteMany({ teacherId: teacher._id });
  await Teacher.findByIdAndDelete(teacher._id);
  await LeaveRequest.deleteMany({ applicantUserId: teacher.userId });
  await RefreshToken.deleteMany({ userId: teacher.userId });
  await User.findByIdAndDelete(teacher.userId);
  return {
    message: "Teacher account deleted. Assigned students were unassigned but kept active.",
  };
}

export async function removeStudentAccount(actor, slug) {
  assertIsPrincipal(actor);
  const student = await Student.findOne({ slug, schoolId: schoolIdOf(actor.schoolId) });
  if (!student) throw new AppError("Student not found", 404);

  const sidv = student._id;
  await Promise.all([
    Attendance.deleteMany({ studentId: sidv }),
    AssignmentSubmission.deleteMany({ studentId: sidv }),
    StudyDiaryEntry.deleteMany({ studentId: sidv }),
    ExamResult.deleteMany({ studentId: sidv }),
    PerformanceEvent.deleteMany({ studentId: sidv }),
    PerformanceRequest.deleteMany({ studentId: sidv }),
    TeacherFeedback.deleteMany({ studentId: sidv }),
    LeaveRequest.deleteMany({ applicantUserId: student.userId }),
  ]);
  await Student.findByIdAndDelete(sidv);
  await RefreshToken.deleteMany({ userId: student.userId });
  await User.findByIdAndDelete(student.userId);
  return { message: "Student account deleted successfully." };
}

/* ===========================
   School profile
=========================== */
export async function getSchoolProfile(schoolId) {
  const school = await School.findById(schoolIdOf(schoolId));
  if (!school) throw new AppError("School not found", 404);
  return school;
}

export async function updateSchoolProfile(schoolId, patch) {
  const school = await School.findById(schoolIdOf(schoolId));
  if (!school) throw new AppError("School not found", 404);
  const allowed = ["schoolName", "phone", "address", "logo"];
  for (const k of allowed) if (k in patch) school[k] = patch[k];
  await school.save();
  return school;
<<<<<<< HEAD
}


/* ===========================
   Delegated permissions (principal only)
=========================== */
export async function setAccountPermissions(actor, kind, slug, permissions) {
  assertIsPrincipal(actor);
  const Model = kind === "teacher" ? Teacher : Staff;
  const profile = await Model.findOne({ slug, schoolId: schoolIdOf(actor.schoolId) });
  if (!profile) throw new AppError("Account not found", 404);
  const clean = [...new Set((permissions || []).filter((p) => PERMISSION_KEYS.includes(p)))];
  await User.findByIdAndUpdate(profile.userId, { permissions: clean });
  return { permissions: clean };
}


/* ===========================
   Options for the "add student" form (real classes, no hard-coded list)
=========================== */
export async function getSectionOptions(actor) {
  const schoolId = schoolIdOf(actor.schoolId);
  const filter = { schoolId, isActive: true };
  const teacher = await actorTeacher(actor); // null for principal / delegates
  if (teacher) filter.classTeacherId = teacher._id; // plain teachers: only their own classes
  const sections = await Section.find(filter)
    .populate("classTeacherId", "firstName lastName")
    .sort({ gradeClass: 1, section: 1 });

  const byClass = new Map();
  for (const s of sections) {
    if (!byClass.has(s.gradeClass)) byClass.set(s.gradeClass, []);
    byClass.get(s.gradeClass).push({
      section: s.section,
      classTeacher: s.classTeacherId ? `${s.classTeacherId.firstName} ${s.classTeacherId.lastName}`.trim() : "",
    });
  }
  const classes = [...byClass.entries()]
    .map(([gradeClass, secs]) => ({ gradeClass, sections: secs }))
    .sort((a, b) => a.gradeClass.localeCompare(b.gradeClass, undefined, { numeric: true, sensitivity: "base" }));
  return { classes };
}
=======
}
>>>>>>> 698c565fe4e1c9d358d10a72dc9aa467febb9d87
