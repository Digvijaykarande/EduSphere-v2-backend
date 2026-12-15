import Section from "../models/Section.js";
import Event from "../models/events.js";
import { ROLES } from "../models/constants.js";
import { hasPermission } from "../middleware/permission.middleware.js";
import { getSchoolStudents, getSchoolTeachers, getSchoolStaff } from "./school.service.js";

const sid = (v) => v?._id || v;
const esc = (s) => String(s).slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Role-aware global search. Every group is scoped to what the caller may
 * already see elsewhere in the app - search never widens access.
 */
export async function globalSearch(user, q) {
  const term = String(q || "").trim();
  if (term.length < 2) return { students: [], teachers: [], staff: [], classes: [], events: [] };
  const school = sid(user.schoolId);
  const re = new RegExp(esc(term), "i");
  const canPeople = user.role === ROLES.SCHOOL || user.role === ROLES.TEACHER || hasPermission(user, "MANAGE_ACCOUNTS");
  const canAcademics = hasPermission(user, "MANAGE_ACADEMICS");

  const [students, teachers, staff, classes, events] = await Promise.all([
    canPeople ? getSchoolStudents(user, { search: term, limit: 5 }).catch(() => ({ items: [] })) : { items: [] },
    canPeople ? getSchoolTeachers(user, { search: term, limit: 5 }).catch(() => ({ items: [] })) : { items: [] },
    canPeople ? getSchoolStaff(user, { search: term, limit: 5 }).catch(() => ({ items: [] })) : { items: [] },
    canAcademics
      ? Section.find({ schoolId: school, isActive: true, $or: [{ gradeClass: re }, { section: re }] })
          .sort({ gradeClass: 1, section: 1 })
          .limit(5)
          .select("gradeClass section slug")
      : [],
    school ? Event.find({ school, title: re }).sort({ date: -1 }).limit(4).select("title date category").lean() : [],
  ]);

  const fullName = (o) => `${o.firstName || ""} ${o.lastName || ""}`.trim();
  return {
    students: students.items.map((s) => ({ id: s._id, label: fullName(s), sub: `${s.gradeClass}${s.section ? ` - ${s.section}` : ""} · Roll ${s.rollNumber}` })),
    teachers: teachers.items.map((t) => ({ id: t._id, label: fullName(t), sub: t.employeeId })),
    staff: staff.items.map((t) => ({ id: t._id, label: fullName(t), sub: t.employeeId })),
    classes: classes.map((c) => ({ id: c._id, label: `${c.gradeClass} - ${c.section}`, sub: "Class" })),
    events: events.map((e) => ({ id: e._id, label: e.title, sub: `${e.category || "Event"} · ${e.date}` })),
  };
}
