import AppError from "../utils/AppError.js";
import Section from "../models/Section.js";
import Student from "../models/Student.js";
import Teacher from "../models/Teacher.js";
import Staff from "../models/Staff.js";

/**
 * Normalise a class / section label so "Class 10", "class 10", "10" and
 * "Grade 10" all compare equal (the student form offers "10", the section
 * form creates "Class 10"). Same for "Section A" vs "A".
 */
export function normLabel(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^(class|grade|std\.?|standard)\s*[-:]?\s*/, "")
    .replace(/^section\s*[-:]?\s*/, "")
    .replace(/\s+/g, " ");
}

const sid = (schoolId) => schoolId?._id || schoolId;

/** Find the active Section matching a student's grade/section labels. */
export async function findSectionFor(schoolId, gradeClass, sectionName) {
  const sections = await Section.find({ schoolId: sid(schoolId), isActive: true });
  const g = normLabel(gradeClass);
  const s = normLabel(sectionName || "A");
  return (
    sections.find((x) => normLabel(x.gradeClass) === g && normLabel(x.section) === s) ||
    null
  );
}

/**
 * Link every not-yet-linked student whose grade/section labels match this
 * section. Called whenever a section is created so students enrolled before
 * the section existed are picked up.
 */
export async function linkStudentsToSection(section) {
  const g = normLabel(section.gradeClass);
  const s = normLabel(section.section);
  const candidates = await Student.find({
    schoolId: section.schoolId,
    sectionId: null,
  }).select("_id gradeClass section");
  const ids = candidates
    .filter((st) => normLabel(st.gradeClass) === g && normLabel(st.section) === s)
    .map((st) => st._id);
  if (ids.length) {
    await Student.updateMany(
      { _id: { $in: ids } },
      { $set: { sectionId: section._id, gradeClass: section.gradeClass, section: section.section } }
    );
  }
  return ids.length;
}

/**
 * Create the Student / Teacher / Staff profile for a freshly provisioned
 * user. Students are linked to their Section here - without sectionId every
 * roster, attendance, homework, timetable and leave query comes back empty.
 */
export async function createRoleProfile(user, invite) {
  if (invite.roleModel === "Student") {
    const slug = await Student.generateUniqueStudentSlug();
    const section = await findSectionFor(invite.schoolId, invite.gradeClass, invite.section);
    return Student.create({
      slug,
      userId: user._id,
      schoolId: invite.schoolId,
      rollNumber: invite.rollNumber,
      firstName: invite.firstName,
      middleName: invite.middleName || "",
      lastName: invite.lastName,
      motherName: invite.motherName || "",
      gradeClass: section ? section.gradeClass : invite.gradeClass,
      section: section ? section.section : invite.section || "A",
      sectionId: section ? section._id : null,
      gender: invite.gender,
      dateOfBirth: invite.dateOfBirth ? new Date(invite.dateOfBirth) : undefined,
      parentName: invite.parentName || "",
      parentEmail: invite.contactEmail || "",
      parentPhone: invite.parentPhone || "",
      address: invite.address || "",
      assignedTeacherId: invite.assignedTeacherId || (section ? section.classTeacherId : null) || null,
    });
  }
  if (invite.roleModel === "Teacher") {
    const slug = await Teacher.generateUniqueTeacherSlug();
    return Teacher.create({
      slug,
      userId: user._id,
      schoolId: invite.schoolId,
      employeeId: invite.employeeId,
      firstName: invite.firstName,
      lastName: invite.lastName,
      gender: invite.gender,
      phone: invite.phone || "",
      qualification: invite.qualification || "",
      experience: invite.experience || 0,
      subjects: invite.subjects || [],
      department: invite.department || "",
    });
  }
  if (invite.roleModel === "Staff") {
    const slug = await Staff.generateUniqueStaffSlug();
    return Staff.create({
      slug,
      userId: user._id,
      schoolId: invite.schoolId,
      employeeId: invite.employeeId,
      firstName: invite.firstName,
      lastName: invite.lastName,
      gender: invite.gender,
      phone: invite.phone || "",
      qualification: invite.qualification || "",
      experience: invite.experience || 0,
      staffType: invite.staffType,
      customTitle: invite.customTitle || "",
      department: invite.department || "",
    });
  }
  throw new AppError(`Unknown roleModel in invite payload: ${invite.roleModel}`, 500);
}
