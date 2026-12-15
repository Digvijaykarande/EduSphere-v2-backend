import AppError from "../utils/AppError.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import Teacher from "../models/Teacher.js";
import Section from "../models/Section.js";

function targetSchoolId(schoolId) {
  return schoolId?._id || schoolId;
}

async function assertBelongsToSchool(sid, teacherId, sectionId) {
  const [teacher, section] = await Promise.all([
    Teacher.findOne({ _id: teacherId, schoolId: sid }),
    Section.findOne({ _id: sectionId, schoolId: sid, isActive: true }),
  ]);
  if (!teacher) throw new AppError("teacherId does not belong to your school", 400);
  if (!section) throw new AppError("sectionId not found or inactive", 400);
  return { teacher, section };
}

const TEACHING = ["SUBJECT_TEACHER", "CO_TEACHER"];

/**
 * Keep Section.classTeacherId (source of truth for "who is the class teacher")
 * and the CLASS_TEACHER role on assignment rows in step: only one teacher per
 * section can hold it, and handing it over strips it from the previous holder.
 */
async function makeClassTeacher(sid, sectionId, teacherId) {
  const section = await Section.findOne({ _id: sectionId, schoolId: sid });
  if (!section) return;
  const previous = section.classTeacherId ? String(section.classTeacherId) : null;
  section.classTeacherId = teacherId;
  await section.save();

  if (previous && previous !== String(teacherId)) {
    const row = await TeacherAssignment.findOne({ teacherId: previous, sectionId });
    if (row && row.roles.includes("CLASS_TEACHER")) {
      row.roles = row.roles.filter((r) => r !== "CLASS_TEACHER");
      if (row.roles.length === 0) await TeacherAssignment.deleteOne({ _id: row._id });
      else await row.save();
    }
  }
}

/** Hand the class-teacher role of a section to `teacherId` (keeps row + section in sync). */
export async function assignClassTeacher(sid, sectionId, teacherId) {
  await makeClassTeacher(sid, sectionId, teacherId);
  return ensureClassTeacherRow(sid, sectionId, teacherId);
}

/** Make sure the section's current class teacher has a CLASS_TEACHER row (display + allocation list). */
export async function ensureClassTeacherRow(sid, sectionId, teacherId) {
  const existing = await TeacherAssignment.findOne({ teacherId, sectionId });
  if (existing) {
    if (!existing.roles.includes("CLASS_TEACHER")) {
      existing.roles = [...existing.roles, "CLASS_TEACHER"];
      existing.isActive = true;
      await existing.save();
    }
    return existing;
  }
  return TeacherAssignment.create({
    schoolId: sid,
    teacherId,
    sectionId,
    roles: ["CLASS_TEACHER"],
    subjects: [],
  });
}

/**
 * Create an assignment, or - if this (teacher, section) pair already has a
 * row - merge the new roles / subjects into it. Becoming CLASS_TEACHER also
 * updates the section itself.
 */
export async function createOrMergeAssignment(schoolId, data) {
  const sid = targetSchoolId(schoolId);
  await assertBelongsToSchool(sid, data.teacherId, data.sectionId);

  const roles = data.roles?.length ? data.roles : ["SUBJECT_TEACHER"];
  const subjects = data.subjects || [];
  if (roles.some((r) => TEACHING.includes(r)) && subjects.length === 0) {
    throw new AppError("Pick at least one subject for a teaching role.", 400);
  }

  let row = await TeacherAssignment.findOne({ teacherId: data.teacherId, sectionId: data.sectionId });
  if (row) {
    row.roles = Array.from(new Set([...row.roles, ...roles]));
    row.subjects = Array.from(new Set([...row.subjects, ...subjects]));
    row.isActive = true;
    await row.save();
  } else {
    row = await TeacherAssignment.create({
      schoolId: sid,
      teacherId: data.teacherId,
      sectionId: data.sectionId,
      roles,
      subjects,
    });
  }

  if (roles.includes("CLASS_TEACHER")) await makeClassTeacher(sid, data.sectionId, data.teacherId);
  return row;
}

export async function getAssignments(schoolId, { teacherId, sectionId } = {}) {
  const sid = targetSchoolId(schoolId);
  const query = { schoolId: sid, isActive: true };
  if (teacherId) query.teacherId = teacherId;
  if (sectionId) query.sectionId = sectionId;

  return TeacherAssignment.find(query)
    .populate("teacherId", "firstName lastName employeeId slug")
    .populate("sectionId", "gradeClass section slug")
    .sort({ createdAt: -1 });
}

export async function updateAssignment(schoolId, id, patch) {
  const sid = targetSchoolId(schoolId);
  const assignment = await TeacherAssignment.findOne({ _id: id, schoolId: sid });
  if (!assignment) throw new AppError("Assignment not found", 404);

  if (patch.roles) {
    const hadClass = assignment.roles.includes("CLASS_TEACHER");
    if (hadClass && !patch.roles.includes("CLASS_TEACHER")) {
      throw new AppError(
        "To change the class teacher, make another teacher the class teacher of this section.",
        400
      );
    }
    assignment.roles = patch.roles;
    if (patch.roles.includes("CLASS_TEACHER") && !hadClass) {
      await makeClassTeacher(sid, assignment.sectionId, assignment.teacherId);
    }
  }
  if (patch.subjects) assignment.subjects = patch.subjects;
  if (patch.isActive !== undefined) assignment.isActive = patch.isActive;
  await assignment.save();
  return assignment;
}

export async function deleteAssignment(schoolId, id) {
  const sid = targetSchoolId(schoolId);
  const assignment = await TeacherAssignment.findOne({ _id: id, schoolId: sid });
  if (!assignment) throw new AppError("Assignment not found", 404);

  // The class teacher is required on a section: removing the allocation only
  // strips teaching/mentor roles, the class-teacher role stays until handed over.
  if (assignment.roles.includes("CLASS_TEACHER")) {
    assignment.roles = ["CLASS_TEACHER"];
    assignment.subjects = [];
    await assignment.save();
    return { message: "Teaching roles removed. Assign another class teacher to fully release this teacher." };
  }
  await assignment.deleteOne();
  return { message: "Assignment removed" };
}

/**
 * Self-service lookup for a logged-in teacher: their own sections + subjects,
 * used to populate the AttendanceToolbar dropdowns so a teacher only ever
 * sees class/section/subject combinations they're actually allowed to mark.
 */
export async function getMyAssignments(schoolId, teacherUserId) {
  const sid = targetSchoolId(schoolId);
  const teacher = await Teacher.findOne({ userId: teacherUserId, schoolId: sid });
  if (!teacher) throw new AppError("Teacher profile not found", 404);

  const assignments = await TeacherAssignment.find({
    teacherId: teacher._id,
    schoolId: sid,
    isActive: true,
  }).populate("sectionId", "gradeClass section slug classTeacherId");

  return {
    teacherId: teacher._id,
    assignments,
  };
}

/**
 * Core authorization check reused by the attendance service: does this
 * teacher have an active assignment to teach `subject` for `sectionId`?
 */
export async function assertTeacherCanMark({ teacherId, sectionId, subject }) {
  const assignment = await TeacherAssignment.findOne({
    teacherId,
    sectionId,
    isActive: true,
    // Rows from before multi-role allocations have no `roles` (= subject teacher).
    $or: [{ roles: { $in: ["SUBJECT_TEACHER", "CO_TEACHER"] } }, { roles: { $exists: false } }],
    subjects: subject,
  });
  if (!assignment) {
    throw new AppError(
      "You are not assigned to teach this subject for this section",
      403
    );
  }
  return assignment;
}
