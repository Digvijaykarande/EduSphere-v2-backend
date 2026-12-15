import AppError from "../utils/AppError.js";
import School from "../models/School.js";
import Teacher from "../models/Teacher.js";
import Student from "../models/Student.js";
import { ROLES } from "../models/constants.js";

/**
 * Director-managed lists for one school:
 *   departments    -> Department field when adding a teacher / staff
 *   courses        -> "Course / subject assign" when adding a teacher
 *   qualifications -> Qualification (degrees) when adding a teacher / staff
 *   roles          -> Role assign when adding staff
 *   classes        -> { name, divisions: [] } for Student class & division selection
 * Stored on School.catalog.
 */

export const CATALOG_KINDS = ["departments", "courses", "qualifications", "roles"];

const DEFAULT_COURSES = [
  "dsa with python",
  "java",
  "Mathematics",
  "Marathi",
  "Computer Science",
];
const DEFAULT_QUALIFICATIONS = [
  "B.A", "B.Sc", "B.Com", "B.Ed", "BBA", "BCA", "B.Tech", "B.E", "B.Pharm",
  "LL.B", "M.A", "M.Sc", "M.Com", "M.Ed", "MBA", "MCA", "M.Tech", "M.E",
  "M.Phil", "Ph.D", "D.Ed", "NET", "SET",
];
const DEFAULT_ROLES = [
  "LAB ASSISTANT",
  "LIBRARIAN",
  "CASHIER",
  "ACCOUNTANT",
  "RECEPTIONIST",
  "OFFICE CLERK",
];

// Common short forms and full forms treated as the same item
const ALIAS_GROUPS = [
  ["mca", "masterofcomputerapplication", "masterofcomputerapplications"],
  ["bca", "bachelorofcomputerapplication", "bachelorofcomputerapplications"],
  ["mba", "masterofbusinessadministration"],
  ["bba", "bachelorofbusinessadministration"],
  ["msc", "masterofscience"],
  ["bsc", "bachelorofscience"],
  ["mcom", "masterofcommerce"],
  ["bcom", "bachelorofcommerce"],
  ["ma", "masterofarts"],
  ["ba", "bachelorofarts"],
  ["btech", "bacheloroftechnology"],
  ["mtech", "masteroftechnology"],
  ["be", "bachelorofengineering"],
  ["me", "masterofengineering"],
  ["cs", "computerscience"],
  ["it", "informationtechnology"],
  ["pe", "physicaleducation"],
  ["hr", "humanresources", "humanresourcemanagement"],
  ["ai", "artificialintelligence"],
  ["ds", "datascience"],
];

const cleanKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

const ALIAS_CANONICAL = (() => {
  const map = new Map();
  for (const group of ALIAS_GROUPS) {
    const canonical = group[0];
    for (const entry of group) map.set(entry, canonical);
  }
  return map;
})();

const VERSION_CONTEXT_RE =
  /\b(V\d+|VERSION\s*\d+(\.\d+)*|VER\s*\d+(\.\d+)*|REV\s*\d+(\.\d+)*|EDITION\s*\d+|ED\s*\d+|PART\s*\d+|MODULE\s*\d+|UNIT\s*\d+|SEM\s*\d+|SEMESTER\s*\d+|YEAR\s*\d+|LEVEL\s*\d+|STAGE\s*\d+|PHASE\s*\d+)\b|\b\d+\.\d+(\.\d+)*\b/i;

function assertCatalogRules(kind, name) {
  if (kind === "departments" && /\d/.test(name)) {
    throw new AppError("Department name cannot contain numbers.", 400);
  }
  if (kind === "courses" && /\d/.test(name) && !VERSION_CONTEXT_RE.test(name)) {
    throw new AppError(
      "Numbers in a course/subject are only allowed with version words (e.g., V2, Version 2, Part 1, Sem 1).",
      400
    );
  }
}

const schoolIdOf = (v) => v?._id || v;

export const norm = (s) => {
  const k = cleanKey(s);
  return ALIAS_CANONICAL.get(k) || k;
};

export function cleanName(raw) {
  const name = String(raw ?? "").replace(/\s+/g, " ").trim().toUpperCase();
  if (!name) throw new AppError("Name is required", 400);
  if (!cleanKey(name)) throw new AppError("Name must contain letters or numbers", 400);
  if (name.length > 80) throw new AppError("Name is too long (max 80 characters)", 400);
  if (name.includes(",")) throw new AppError("Commas are not allowed in a name", 400);
  return name;
}

function cleanDivisionList(divisions) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(divisions) ? divisions : []) {
    const div = String(raw ?? "").replace(/\s+/g, " ").trim().toUpperCase();
    const key = cleanKey(div);
    if (div && key && div.length <= 10 && !seen.has(key)) {
      seen.add(key);
      out.push(div);
    }
  }
  return out;
}

function normalizeClasses(list, students = []) {
  const countMap = new Map();
  for (const st of students) {
    const clsKey = norm(st.gradeClass);
    if (!clsKey) continue;
    const divKey = cleanKey(st.section || "A");
    countMap.set(`${clsKey}::${divKey}`, (countMap.get(`${clsKey}::${divKey}`) || 0) + 1);
  }

  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    const rawName = typeof item === "string" ? item : item?.name;
    const clsName = String(rawName ?? "").replace(/\s+/g, " ").trim().toUpperCase();
    const key = norm(clsName);
    if (!clsName || !key || seen.has(key)) continue;
    seen.add(key);

    const divs = cleanDivisionList(item?.divisions);
    out.push({
      name: clsName,
      divisions: divs.length > 0 ? divs : ["A"],
      divisionCounts: divs.map((d) => ({
        division: d,
        count: countMap.get(`${key}::${cleanKey(d)}`) || 0,
      })),
    });
  }
  return out;
}

function kindOf(kind) {
  if (!CATALOG_KINDS.includes(kind)) throw new AppError("Unknown list", 400);
  return kind;
}

function assertDirector(actor) {
  if (actor?.role !== ROLES.SCHOOL) {
    throw new AppError("Only the director can change these lists", 403);
  }
}

export function uniqueNames(list) {
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const n = String(raw ?? "").replace(/\s+/g, " ").trim().toUpperCase();
    const k = norm(n);
    if (n && k && n.length <= 80 && !n.includes(",") && !seen.has(k)) {
      seen.add(k);
      out.push(n);
    }
  }
  return out;
}

const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: "base" });

export async function getCatalogCounts(schoolId) {
  const sid = schoolIdOf(schoolId);
  const school = await School.findById(sid).select("catalog").lean();
  if (!school) return { totalDepartments: 0, totalCourses: 0 };

  let catalog = school.catalog || {};
  if (!catalog.seeded) {
    const teachers = await Teacher.find({ schoolId: sid })
      .select("department subjects qualification")
      .lean();
    catalog = {
      departments: uniqueNames(teachers.map((t) => t.department)),
      courses: uniqueNames([
        ...DEFAULT_COURSES,
        ...teachers.flatMap((t) => t.subjects || []),
      ]),
      qualifications: uniqueNames([
        ...DEFAULT_QUALIFICATIONS,
        ...teachers.flatMap((t) => String(t.qualification || "").split(",")),
      ]),
    };
  }

  return {
    totalDepartments: (catalog.departments || []).length,
    totalCourses: (catalog.courses || []).length,
  };
}

export async function getCatalog(actor) {
  const schoolId = schoolIdOf(actor.schoolId);
  const school = await School.findById(schoolId).select("catalog").lean();
  if (!school) throw new AppError("School not found", 404);

  const [teachers, students] = await Promise.all([
    Teacher.find({ schoolId }).select("department subjects qualification").lean(),
    Student.find({ schoolId }).select("gradeClass section").lean(),
  ]);

  let catalog = school.catalog || {};

  if (!catalog.seeded) {
    const seeded = {
      departments: uniqueNames(teachers.map((t) => t.department)),
      courses: uniqueNames([
        ...DEFAULT_COURSES,
        ...teachers.flatMap((t) => t.subjects || []),
      ]),
      qualifications: uniqueNames([
        ...DEFAULT_QUALIFICATIONS,
        ...teachers.flatMap((t) => String(t.qualification || "").split(",")),
      ]),
      roles: uniqueNames(DEFAULT_ROLES),
      classes: [],
    };
    await School.updateOne(
      { _id: schoolId, "catalog.seeded": { $ne: true } },
      {
        $set: {
          "catalog.departments": seeded.departments,
          "catalog.courses": seeded.courses,
          "catalog.qualifications": seeded.qualifications,
          "catalog.roles": seeded.roles,
          "catalog.classes": seeded.classes,
          "catalog.seeded": true,
        },
      }
    );
    catalog = seeded;
  }

  const deptCount = new Map();
  const courseCount = new Map();
  for (const t of teachers) {
    if (t.department) deptCount.set(t.department, (deptCount.get(t.department) || 0) + 1);
    for (const s of t.subjects || []) courseCount.set(s, (courseCount.get(s) || 0) + 1);
  }
  const shape = (names, counts) =>
    [...(names || [])].sort(byName).map((name) => ({
      name,
      count: counts?.get(name) || 0,
    }));

  const normalizedClasses = normalizeClasses(catalog.classes, students);

  return {
    departments: shape(catalog.departments, deptCount),
    courses: shape(catalog.courses, courseCount),
    qualifications: shape(catalog.qualifications, null),
    roles: shape(catalog.roles?.length ? catalog.roles : DEFAULT_ROLES, null),
    classes: normalizedClasses,
  };
}

export async function addCatalogItem(actor, kind, rawName) {
  assertDirector(actor);
  kind = kindOf(kind);
  const name = cleanName(rawName);
  assertCatalogRules(kind, name);

  const catalog = await getCatalog(actor);
  const existing = catalog[kind].find((i) => norm(i.name) === norm(name));
  if (existing) {
    if (cleanKey(existing.name) === cleanKey(name)) {
      throw new AppError(`"${existing.name}" is already in the list.`, 400);
    }
    throw new AppError(`"${existing.name}" is already added (same as "${name}").`, 400);
  }

  await School.updateOne(
    { _id: schoolIdOf(actor.schoolId) },
    { $addToSet: { [`catalog.${kind}`]: name } }
  );
  return getCatalog(actor);
}

export async function addClassCatalogItem(actor, { name: rawName, divisions: rawDivisions }) {
  assertDirector(actor);
  const clsName = cleanName(rawName);
  const divisions = cleanDivisionList(rawDivisions);
  if (divisions.length === 0) {
    throw new AppError("Select at least one division for the class.", 400);
  }

  const schoolId = schoolIdOf(actor.schoolId);
  const catalog = await getCatalog(actor);
  const existing = (catalog.classes || []).find((c) => norm(c.name) === norm(clsName));
  if (existing) {
    throw new AppError(`Class "${existing.name}" already exists.`, 400);
  }

  await School.updateOne(
    { _id: schoolId },
    { $push: { "catalog.classes": { name: clsName, divisions } } }
  );
  return getCatalog(actor);
}

export async function deleteClassCatalogItem(actor, rawName) {
  assertDirector(actor);
  const clsName = String(rawName ?? "").trim().toUpperCase();
  const schoolId = schoolIdOf(actor.schoolId);

  await getCatalog(actor);
  const res = await School.updateOne(
    { _id: schoolId },
    { $pull: { "catalog.classes": { name: clsName } } }
  );
  if (!res.modifiedCount) throw new AppError("Class not found", 404);
  return getCatalog(actor);
}

export async function renameCatalogItem(actor, kind, from, rawTo) {
  assertDirector(actor);
  kind = kindOf(kind);
  const to = cleanName(rawTo);
  assertCatalogRules(kind, to);
  const prev = String(from ?? "").trim();
  const schoolId = schoolIdOf(actor.schoolId);

  const catalog = await getCatalog(actor);
  if (!catalog[kind].some((i) => i.name === prev)) {
    throw new AppError("Item not found", 404);
  }
  const conflict = catalog[kind].find((i) => i.name !== prev && norm(i.name) === norm(to));
  if (conflict) {
    throw new AppError(`"${conflict.name}" already exists (same as "${to}").`, 400);
  }

  const res = await School.updateOne(
    { _id: schoolId, [`catalog.${kind}`]: prev },
    { $set: { [`catalog.${kind}.$`]: to } }
  );
  if (!res.matchedCount) throw new AppError("Item not found", 404);

  if (kind === "departments") {
    await Teacher.updateMany({ schoolId, department: prev }, { $set: { department: to } });
  } else if (kind === "courses") {
    await Teacher.updateMany(
      { schoolId, subjects: prev },
      { $set: { "subjects.$[el]": to } },
      { arrayFilters: [{ el: prev }] }
    );
  }
  return getCatalog(actor);
}

export async function deleteCatalogItem(actor, kind, rawName) {
  assertDirector(actor);
  kind = kindOf(kind);
  const name = String(rawName ?? "").trim();
  const schoolId = schoolIdOf(actor.schoolId);

  await getCatalog(actor);
  const res = await School.updateOne(
    { _id: schoolId },
    { $pull: { [`catalog.${kind}`]: name } }
  );
  if (!res.modifiedCount) throw new AppError("Item not found", 404);

  if (kind === "departments") {
    await Teacher.updateMany({ schoolId, department: name }, { $set: { department: "" } });
  }
  return getCatalog(actor);
}