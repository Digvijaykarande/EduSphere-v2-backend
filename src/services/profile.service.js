import AppError from "../utils/AppError.js";
import User from "../models/User.js";
import Teacher from "../models/Teacher.js";
import Student from "../models/Student.js";
import Staff from "../models/Staff.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import { ROLES, ASSIGNMENT_ROLES, PERMISSIONS } from "../models/constants.js";

const sid = (v) => v?._id || v;
const row = (label, value) => ({ label, value: value === undefined || value === null || value === "" ? "—" : String(value) });
const years = (n) => (n || n === 0 ? `${n} year${Number(n) === 1 ? "" : "s"}` : "");

/** Everything the profile screen shows - real data only, no placeholders. */
export async function getMyProfile(user) {
  const p = user.profile || {};
  const base = {
    fullName: user.name,
    loginId: user.email,
    email: user.contactEmail || user.email,
    phone: p.phone || "",
    address: p.address || "",
    bio: p.bio || "",
    avatarUrl: p.avatarUrl || "",
    role: user.role,
    schoolName: user.schoolId?.schoolName || "",
    permissions: (user.permissions || []).map((k) => ({ key: k, label: PERMISSIONS[k]?.label || k })),
    editableEmployment: false,
    employment: { department: p.department || "", reportingTo: p.reportingTo || "", qualification: p.qualification || "", experience: p.experience || "" },
    stats: [],
    chips: {},
  };

  if (user.role === ROLES.SCHOOL || user.role === ROLES.SUPER_ADMIN) {
    base.editableEmployment = true;
    base.stats = [
      row("Department", p.department),
      row("Reporting To", p.reportingTo),
      row("Qualification", p.qualification),
      row("Experience", p.experience),
    ];
    return base;
  }

  if (user.role === ROLES.TEACHER) {
    const t = await Teacher.findOne({ userId: user._id });
    if (t) {
      base.phone = base.phone || t.phone || "";
      base.stats = [row("Employee ID", t.employeeId), row("Qualification", t.qualification), row("Experience", years(t.experience))];
      base.chips = { "Subjects Taught": t.subjects || [] };
      const assignments = await TeacherAssignment.find({ teacherId: t._id, isActive: true }).populate("sectionId", "gradeClass section");
      const classes = assignments
        .filter((a) => a.sectionId)
        .map((a) => {
          const extra = a.roles.filter((r) => r !== "SUBJECT_TEACHER").map((r) => ASSIGNMENT_ROLES[r]);
          return `${a.sectionId.gradeClass} - ${a.sectionId.section}${extra.length ? ` (${extra.join(", ")})` : ""}`;
        });
      base.chips["Classes Assigned"] = classes;
    }
    return base;
  }

  if (user.role === ROLES.STAFF) {
    const s = await Staff.findOne({ userId: user._id });
    if (s) {
      base.phone = base.phone || s.phone || "";
      base.stats = [
        row("Employee ID", s.employeeId),
        row("Role", s.staffType === "OTHER" ? s.customTitle : String(s.staffType || "").replace(/_/g, " ")),
        row("Department", s.department),
        row("Qualification", s.qualification),
        row("Experience", years(s.experience)),
      ];
    }
    return base;
  }

  if (user.role === ROLES.STUDENT) {
    const st = await Student.findOne({ userId: user._id }).populate("assignedTeacherId", "firstName lastName");
    if (st) {
      base.address = base.address || st.address || "";
      base.stats = [
        row("Roll Number", st.rollNumber),
        row("Class", st.gradeClass),
        row("Section", st.section),
        row("Parent / Guardian", st.parentName),
        row("Class Teacher", st.assignedTeacherId ? `${st.assignedTeacherId.firstName} ${st.assignedTeacherId.lastName}` : ""),
      ];
    }
    return base;
  }
  return base;
}

export async function updateMyProfile(user, patch) {
  const set = {};
  const text = (v, max) => String(v ?? "").trim().slice(0, max);

  if (patch.fullName !== undefined) {
    const name = text(patch.fullName, 100);
    if (name.length < 2) throw new AppError("Name must be at least 2 characters.", 400);
    set.name = name;
  }
  if (patch.phone !== undefined) set["profile.phone"] = text(patch.phone, 20);
  if (patch.address !== undefined) set["profile.address"] = text(patch.address, 300);
  if (patch.bio !== undefined) set["profile.bio"] = text(patch.bio, 500);
  if (patch.avatarUrl !== undefined) {
    const url = text(patch.avatarUrl, 500);
    if (url && !/^https:\/\//i.test(url)) throw new AppError("Avatar must be an https URL.", 400);
    set["profile.avatarUrl"] = url;
  }
  // Only people with nobody above them in the system edit their own employment info.
  if (user.role === ROLES.SCHOOL || user.role === ROLES.SUPER_ADMIN) {
    for (const [k, max] of [["department", 80], ["reportingTo", 80], ["qualification", 120], ["experience", 40]]) {
      if (patch[k] !== undefined) set[`profile.${k}`] = text(patch[k], max);
    }
  }

  await User.updateOne({ _id: user._id }, { $set: set });

  // Keep the role record's name in step with the account name.
  if (set.name) {
    const [first, ...rest] = set.name.split(/\s+/);
    const last = rest.join(" ") || "-";
    const Model = { [ROLES.TEACHER]: Teacher, [ROLES.STUDENT]: Student, [ROLES.STAFF]: Staff }[user.role];
    if (Model) await Model.updateOne({ userId: user._id }, { $set: { firstName: first, lastName: last } });
  }
  const fresh = await User.findById(user._id).populate("schoolId", "schoolName");
  return getMyProfile(fresh);
}
