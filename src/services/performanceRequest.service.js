import crypto from "crypto";
import AppError from "../utils/AppError.js";
import Student from "../models/Student.js";
import Teacher from "../models/Teacher.js";
import Section from "../models/Section.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import PerformanceCategory from "../models/PerformanceCategory.js";
import PerformanceEvent from "../models/PerformanceEvent.js";
import PerformanceRequest from "../models/PerformanceRequest.js";
import { getTeacher, assertOwnsSection, getStudentByUser, fullName, serializeCategory } from "./performance.service.js";

const sid = (schoolId) => schoolId?._id || schoolId;
const MAX_PENDING_PER_STUDENT = 10;

const serialize = (r, extra = {}) => ({
  id: String(r._id),
  label: r.label,
  points: r.points,
  note: r.note,
  status: r.status,
  teacherNote: r.teacherNote,
  awardedPoints: r.awardedPoints,
  createdAt: r.createdAt,
  resolvedAt: r.resolvedAt,
  ...extra,
});

// ---------------------------------------------------------------------------
// Student
// ---------------------------------------------------------------------------

// Teachers who teach the student's class, with the rewards (positive
// categories) each of them has defined, so the student can pick what applies.
export async function getRequestOptions(schoolId, userId) {
  const student = await getStudentByUser(schoolId, userId);
  if (!student.sectionId) throw new AppError("You haven't been assigned to a class yet", 404);

  const assignments = await TeacherAssignment.find({ schoolId: sid(schoolId), sectionId: student.sectionId, isActive: true });
  const ids = [...new Set(assignments.map((a) => String(a.teacherId)))];
  const [teachers, categories] = await Promise.all([
    Teacher.find({ _id: { $in: ids } }).select("_id firstName lastName"),
    PerformanceCategory.find({ teacherId: { $in: ids }, points: { $gt: 0 } }).sort({ createdAt: 1 }),
  ]);

  return {
    teachers: teachers.map((t) => ({
      id: String(t._id),
      name: fullName(t),
      subjects: [...new Set(assignments.filter((a) => String(a.teacherId) === String(t._id)).flatMap((a) => a.subjects))],
      categories: categories.filter((c) => String(c.teacherId) === String(t._id)).map(serializeCategory),
    })),
  };
}

export async function createRequest(schoolId, userId, data) {
  const student = await getStudentByUser(schoolId, userId);
  if (!student.sectionId) throw new AppError("You haven't been assigned to a class yet", 404);

  const assigned = await TeacherAssignment.exists({
    schoolId: sid(schoolId),
    teacherId: data.teacherId,
    sectionId: student.sectionId,
    isActive: true,
  });
  if (!assigned) throw new AppError("That teacher doesn't teach your class", 400);

  let label;
  let points = null;
  let dedupeKey;
  if (data.categoryId) {
    const cat = await PerformanceCategory.findOne({ _id: data.categoryId, teacherId: data.teacherId });
    if (!cat || cat.points <= 0) throw new AppError("That category isn't available for requests", 400);
    ({ label, points } = cat);
    dedupeKey = `c:${cat._id}`;
  } else {
    label = data.label;
    dedupeKey = `x:${label.toLowerCase()}`;
  }

  const open = await PerformanceRequest.countDocuments({ studentId: student._id, status: "PENDING" });
  if (open >= MAX_PENDING_PER_STUDENT) {
    throw new AppError("You have too many pending requests. Wait for your teachers to respond first.", 429);
  }

  try {
    const req = await PerformanceRequest.create({
      schoolId: sid(schoolId),
      studentId: student._id,
      teacherId: data.teacherId,
      sectionId: student.sectionId,
      categoryId: data.categoryId || null,
      label,
      points,
      dedupeKey,
      note: data.note || "",
      studentName: fullName(student),
      rollNumber: student.rollNumber || "",
    });
    return serialize(req);
  } catch (err) {
    if (err?.code === 11000) throw new AppError("You already have a pending request for this with that teacher", 409);
    throw err;
  }
}

export async function listMyRequests(schoolId, userId, q) {
  const student = await getStudentByUser(schoolId, userId);
  const match = { studentId: student._id, ...(q.status ? { status: q.status } : {}) };
  const [rows, total] = await Promise.all([
    PerformanceRequest.find(match)
      .sort({ createdAt: -1, _id: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit),
    PerformanceRequest.countDocuments(match),
  ]);
  const teachers = await Teacher.find({ _id: { $in: [...new Set(rows.map((r) => String(r.teacherId)))] } }).select("_id firstName lastName");
  const names = new Map(teachers.map((t) => [String(t._id), fullName(t)]));
  return {
    requests: rows.map((r) => serialize(r, { teacherName: names.get(String(r.teacherId)) || "Teacher" })),
    total,
    page: q.page,
    hasMore: q.page * q.limit < total,
  };
}

export async function cancelRequest(schoolId, userId, requestId) {
  const student = await getStudentByUser(schoolId, userId);
  const r = await PerformanceRequest.findOneAndUpdate(
    { _id: requestId, studentId: student._id, status: "PENDING" },
    { $set: { status: "CANCELLED", resolvedAt: new Date() } },
    { new: true }
  );
  if (!r) throw new AppError("Request not found or already handled", 404);
  return serialize(r);
}

// ---------------------------------------------------------------------------
// Teacher
// ---------------------------------------------------------------------------

export async function listTeacherRequests(schoolId, userId, q) {
  const teacher = await getTeacher(schoolId, userId);
  const status = q.status || "PENDING";
  const match = { teacherId: teacher._id, status };

  const [rows, total, pending] = await Promise.all([
    PerformanceRequest.find(match)
      .sort(status === "PENDING" ? { createdAt: 1, _id: 1 } : { resolvedAt: -1, _id: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit),
    PerformanceRequest.countDocuments(match),
    PerformanceRequest.countDocuments({ teacherId: teacher._id, status: "PENDING" }),
  ]);

  const sections = await Section.find({ _id: { $in: [...new Set(rows.map((r) => String(r.sectionId)))] } }).select("gradeClass section");
  const labels = new Map(sections.map((s) => [String(s._id), `${s.gradeClass}-${s.section}`]));

  return {
    requests: rows.map((r) =>
      serialize(r, {
        studentId: String(r.studentId),
        studentName: r.studentName,
        rollNumber: r.rollNumber,
        sectionLabel: labels.get(String(r.sectionId)) || "",
        needsPoints: r.points == null,
      })
    ),
    total,
    pending,
    page: q.page,
    hasMore: q.page * q.limit < total,
  };
}

export async function getPendingCount(schoolId, userId) {
  const teacher = await getTeacher(schoolId, userId);
  return { pending: await PerformanceRequest.countDocuments({ teacherId: teacher._id, status: "PENDING" }) };
}

export async function approveRequest(schoolId, userId, requestId, data) {
  const teacher = await getTeacher(schoolId, userId);
  const req = await PerformanceRequest.findOne({ _id: requestId, teacherId: teacher._id, status: "PENDING" });
  if (!req) throw new AppError("Request not found or already handled", 404);

  // Category requests use the value the student saw; custom ones need the teacher's value.
  const points = req.points ?? data.points;
  if (!points) throw new AppError("Enter how many points to award for this request", 400);

  await assertOwnsSection(schoolId, teacher._id, req.sectionId);
  const student = await Student.findOne({ _id: req.studentId, schoolId: sid(schoolId), sectionId: req.sectionId, status: "ACTIVE" }).select(
    "_id firstName lastName rollNumber"
  );
  if (!student) throw new AppError("This student is no longer active in that class", 409);

  // Claim first: two quick taps can never award twice.
  const claimed = await PerformanceRequest.findOneAndUpdate(
    { _id: req._id, status: "PENDING" },
    { $set: { status: "APPROVED", resolvedAt: new Date(), resolvedBy: userId, teacherNote: data.note || "", awardedPoints: points } },
    { new: true }
  );
  if (!claimed) throw new AppError("Request already handled", 409);

  try {
    const event = await PerformanceEvent.create({
      schoolId: sid(schoolId),
      teacherId: teacher._id,
      sectionId: req.sectionId,
      studentId: student._id,
      categoryId: req.categoryId,
      label: req.label,
      points,
      studentName: fullName(student),
      rollNumber: student.rollNumber || "",
      batchId: crypto.randomUUID(),
      awardedBy: userId,
    });
    claimed.eventId = event._id;
    await claimed.save();
  } catch (err) {
    await PerformanceRequest.updateOne(
      { _id: req._id },
      { $set: { status: "PENDING", resolvedAt: null, resolvedBy: null, teacherNote: "", awardedPoints: null } }
    );
    throw err;
  }
  return serialize(claimed);
}

export async function rejectRequest(schoolId, userId, requestId, data) {
  const teacher = await getTeacher(schoolId, userId);
  const r = await PerformanceRequest.findOneAndUpdate(
    { _id: requestId, teacherId: teacher._id, status: "PENDING" },
    { $set: { status: "REJECTED", resolvedAt: new Date(), resolvedBy: userId, teacherNote: data.note || "" } },
    { new: true }
  );
  if (!r) throw new AppError("Request not found or already handled", 404);
  return serialize(r);
}
