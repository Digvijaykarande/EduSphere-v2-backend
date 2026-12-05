import crypto from "crypto";
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Student from "../models/Student.js";
import Teacher from "../models/Teacher.js";
import Section from "../models/Section.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import TeacherFeedback from "../models/TeacherFeedback.js";
import { getTeacher, getStudentByUser, fullName } from "./performance.service.js";
import { r2 } from "../utils/performance.js";

const OID = (v) => new mongoose.Types.ObjectId(String(v));
const sid = (schoolId) => schoolId?._id || schoolId;

// A teacher only sees feedback once at least this many students have
// responded, so a single rating can't be traced back to one student.
export const MIN_RESPONSES = 3;

const currentPeriod = () => new Date().toISOString().slice(0, 7);

const avg = (n) => (n == null ? null : r2(n));

function summarise(rows) {
  const total = rows.length;
  const mean = (key) => {
    const vals = rows.map((r) => r[key]).filter((v) => v != null);
    return vals.length ? r2(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  };
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  rows.forEach((r) => (distribution[r.overall] += 1));
  return {
    total,
    averages: { overall: mean("overall"), clarity: mean("clarity"), engagement: mean("engagement"), support: mean("support") },
    distribution,
  };
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------------------
// Student
// ---------------------------------------------------------------------------

export async function getFeedbackOptions(schoolId, userId) {
  const student = await getStudentByUser(schoolId, userId);
  if (!student.sectionId) throw new AppError("You haven't been assigned to a class yet", 404);
  const period = currentPeriod();

  const assignments = await TeacherAssignment.find({ schoolId: sid(schoolId), sectionId: student.sectionId, isActive: true });
  const ids = [...new Set(assignments.map((a) => String(a.teacherId)))];
  const [teachers, mine] = await Promise.all([
    Teacher.find({ _id: { $in: ids } }).select("_id firstName lastName"),
    TeacherFeedback.find({ studentId: student._id, period }),
  ]);
  const mineBy = new Map(mine.map((f) => [String(f.teacherId), f]));

  return {
    period,
    teachers: teachers.map((t) => {
      const f = mineBy.get(String(t._id));
      return {
        id: String(t._id),
        name: fullName(t),
        subjects: [...new Set(assignments.filter((a) => String(a.teacherId) === String(t._id)).flatMap((a) => a.subjects))],
        mine: f
          ? { overall: f.overall, clarity: f.clarity, engagement: f.engagement, support: f.support, comment: f.comment, updatedAt: f.updatedAt }
          : null,
      };
    }),
  };
}

export async function submitFeedback(schoolId, userId, data) {
  const student = await getStudentByUser(schoolId, userId);
  if (!student.sectionId) throw new AppError("You haven't been assigned to a class yet", 404);

  const assigned = await TeacherAssignment.exists({
    schoolId: sid(schoolId),
    teacherId: data.teacherId,
    sectionId: student.sectionId,
    isActive: true,
  });
  if (!assigned) throw new AppError("That teacher doesn't teach your class", 400);

  const period = currentPeriod();
  const doc = await TeacherFeedback.findOneAndUpdate(
    { studentId: student._id, teacherId: data.teacherId, period },
    {
      $set: {
        sectionId: student.sectionId,
        overall: data.overall,
        clarity: data.clarity ?? null,
        engagement: data.engagement ?? null,
        support: data.support ?? null,
        comment: data.comment || "",
      },
      $setOnInsert: { schoolId: sid(schoolId) },
    },
    { new: true, upsert: true }
  );
  return { period, updatedAt: doc.updatedAt };
}

// ---------------------------------------------------------------------------
// Teacher (anonymous: no student ids, names or timestamps ever leave here)
// ---------------------------------------------------------------------------

export async function getTeacherFeedback(schoolId, userId) {
  const teacher = await getTeacher(schoolId, userId);
  const rows = await TeacherFeedback.find({ teacherId: teacher._id }).select(
    "-studentId -schoolId -createdAt -updatedAt -__v"
  ).lean();

  const distinctStudents = await TeacherFeedback.distinct("studentId", { teacherId: teacher._id });
  const respondents = distinctStudents.length;
  if (respondents < MIN_RESPONSES) {
    return { hidden: true, respondents, minRequired: MIN_RESPONSES };
  }

  // Monthly trend: only months with enough responses to stay anonymous.
  const byPeriod = new Map();
  rows.forEach((r) => byPeriod.set(r.period, [...(byPeriod.get(r.period) || []), r]));
  const trend = [...byPeriod.entries()]
    .filter(([, list]) => list.length >= MIN_RESPONSES)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([period, list]) => ({ period, total: list.length, overall: summarise(list).averages.overall }));

  // Per-class breakdown, same threshold.
  const bySection = new Map();
  rows.forEach((r) => bySection.set(String(r.sectionId), [...(bySection.get(String(r.sectionId)) || []), r]));
  const eligible = [...bySection.entries()].filter(([, list]) => list.length >= MIN_RESPONSES);
  const sections = await Section.find({ _id: { $in: eligible.map(([id]) => id) } }).select("gradeClass section");
  const labels = new Map(sections.map((s) => [String(s._id), `${s.gradeClass}-${s.section}`]));
  const classes = eligible.map(([id, list]) => ({
    label: labels.get(id) || "Class",
    total: list.length,
    overall: summarise(list).averages.overall,
  }));

  // Comments are shuffled and carry only a month, so neither order nor time points to a student.
  const comments = shuffle(rows.filter((r) => r.comment).map((r) => ({ text: r.comment, overall: r.overall, period: r.period }))).slice(0, 100);

  return { hidden: false, respondents, minRequired: MIN_RESPONSES, ...summarise(rows), trend, classes, comments };
}

// ---------------------------------------------------------------------------
// Principal (sees who said what)
// ---------------------------------------------------------------------------

export async function getSchoolOverview(schoolId) {
  const [teachers, groups] = await Promise.all([
    Teacher.find({ schoolId: sid(schoolId) }).select("_id firstName lastName"),
    TeacherFeedback.aggregate([
      { $match: { schoolId: OID(sid(schoolId)) } },
      {
        $group: {
          _id: "$teacherId",
          total: { $sum: 1 },
          overall: { $avg: "$overall" },
          clarity: { $avg: "$clarity" },
          engagement: { $avg: "$engagement" },
          support: { $avg: "$support" },
          last: { $max: "$updatedAt" },
        },
      },
    ]),
  ]);
  const stats = new Map(groups.map((g) => [String(g._id), g]));
  const list = teachers.map((t) => {
    const g = stats.get(String(t._id));
    return {
      id: String(t._id),
      name: fullName(t),
      total: g?.total || 0,
      averages: { overall: avg(g?.overall), clarity: avg(g?.clarity), engagement: avg(g?.engagement), support: avg(g?.support) },
      lastAt: g?.last || null,
    };
  });
  list.sort((a, b) => (b.averages.overall ?? -1) - (a.averages.overall ?? -1) || a.name.localeCompare(b.name));
  return { teachers: list };
}

export async function getTeacherFeedbackForPrincipal(schoolId, teacherId, q) {
  const teacher = await Teacher.findOne({ _id: teacherId, schoolId: sid(schoolId) }).select("_id firstName lastName");
  if (!teacher) throw new AppError("Teacher not found", 404);

  const match = { schoolId: OID(sid(schoolId)), teacherId: teacher._id, ...(q.period ? { period: q.period } : {}) };
  const [all, rows] = await Promise.all([
    TeacherFeedback.find(match).select("period overall clarity engagement support").lean(),
    TeacherFeedback.find(match)
      .sort({ updatedAt: -1, _id: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean(),
  ]);

  const [students, sections] = await Promise.all([
    Student.find({ _id: { $in: rows.map((r) => r.studentId) } }).select("_id firstName lastName rollNumber"),
    Section.find({ _id: { $in: rows.map((r) => r.sectionId) } }).select("gradeClass section"),
  ]);
  const sBy = new Map(students.map((s) => [String(s._id), s]));
  const secBy = new Map(sections.map((s) => [String(s._id), `${s.gradeClass}-${s.section}`]));

  return {
    teacher: { id: String(teacher._id), name: fullName(teacher) },
    ...summarise(all),
    periods: [...new Set(all.map((r) => r.period))].sort().reverse(),
    feedback: rows.map((r) => {
      const s = sBy.get(String(r.studentId));
      return {
        id: String(r._id),
        studentName: s ? fullName(s) : "Former student",
        rollNumber: s?.rollNumber || "",
        sectionLabel: secBy.get(String(r.sectionId)) || "",
        period: r.period,
        overall: r.overall,
        clarity: r.clarity,
        engagement: r.engagement,
        support: r.support,
        comment: r.comment,
        updatedAt: r.updatedAt,
      };
    }),
    page: q.page,
    hasMore: q.page * q.limit < all.length,
  };
}
