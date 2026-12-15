import Wing from "../models/Wing.js";
import Section from "../models/Section.js";
import Student from "../models/Student.js";
import Teacher from "../models/Teacher.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import { SUBJECTS as DEFAULT_SUBJECTS } from "../models/attendance.constants.js";

const sid = (v) => v?._id || v;
const key = (g) => String(g || "").trim().toLowerCase();
const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });

/**
 * The whole academic hierarchy in one call, built from real data only:
 *   Wing (optional grouping)  ->  Class  ->  Section (class teacher, students, subjects)
 * Classes that are not in any wing come back under `ungrouped` so nothing is hidden.
 */
export async function getAcademicStructure(schoolId) {
  const school = sid(schoolId);
  const [wings, sections, studentCounts] = await Promise.all([
    Wing.find({ schoolId: school, isActive: true }).sort({ order: 1, createdAt: 1 }),
    Section.find({ schoolId: school, isActive: true })
      .populate("classTeacherId", "firstName lastName slug")
      .sort({ gradeClass: 1, section: 1 }),
    Student.aggregate([
      { $match: { schoolId: school, status: "ACTIVE", sectionId: { $ne: null } } },
      { $group: { _id: "$sectionId", n: { $sum: 1 } } },
    ]),
  ]);
  const countBySection = new Map(studentCounts.map((c) => [String(c._id), c.n]));

  // class name -> class node
  const classes = new Map();
  for (const s of sections) {
    const k = key(s.gradeClass);
    if (!classes.has(k)) classes.set(k, { gradeClass: s.gradeClass, sections: [], students: 0 });
    const node = classes.get(k);
    const students = countBySection.get(String(s._id)) || 0;
    node.students += students;
    node.sections.push({
      _id: s._id,
      slug: s.slug,
      section: s.section,
      room: s.room,
      seatCapacity: s.seatCapacity,
      students,
      subjects: s.subjects || [],
      classTeacher: s.classTeacherId
        ? { _id: s.classTeacherId._id, name: `${s.classTeacherId.firstName} ${s.classTeacherId.lastName}`.trim() }
        : null,
    });
  }

  const used = new Set();
  const wingNodes = wings.map((w) => {
    const list = (w.gradeClasses || []).map((g) => {
      used.add(key(g));
      return classes.get(key(g)) || { gradeClass: g, sections: [], students: 0 };
    });
    list.sort((a, b) => natural(a.gradeClass, b.gradeClass));
    return {
      _id: w._id,
      slug: w.slug,
      name: w.name,
      iconName: w.iconName,
      gradeClasses: w.gradeClasses || [],
      classes: list,
      sectionsCount: list.reduce((n, c) => n + c.sections.length, 0),
      studentsCount: list.reduce((n, c) => n + c.students, 0),
    };
  });

  const ungrouped = [...classes.entries()]
    .filter(([k]) => !used.has(k))
    .map(([, v]) => v)
    .sort((a, b) => natural(a.gradeClass, b.gradeClass));

  return {
    wings: wingNodes,
    ungrouped,
    totals: {
      wings: wings.length,
      classes: classes.size,
      sections: sections.length,
      students: [...countBySection.values()].reduce((a, b) => a + b, 0),
    },
  };
}

/** Subject suggestions: sensible defaults + everything this school has already used. */
export async function getSubjectCatalog(schoolId) {
  const school = sid(schoolId);
  const [fromSections, fromTeachers, fromAssignments] = await Promise.all([
    Section.distinct("subjects", { schoolId: school }),
    Teacher.distinct("subjects", { schoolId: school }),
    TeacherAssignment.distinct("subjects", { schoolId: school }),
  ]);
  const map = new Map();
  for (const s of [...DEFAULT_SUBJECTS, ...fromSections, ...fromTeachers, ...fromAssignments]) {
    const name = String(s || "").trim();
    if (name && !map.has(name.toLowerCase())) map.set(name.toLowerCase(), name);
  }
  return [...map.values()].sort(natural);
}
