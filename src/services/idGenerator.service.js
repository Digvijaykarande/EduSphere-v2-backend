import Counter from "../models/Counter.js";
import School from "../models/School.js";
import { INSTITUTION_TYPES } from "../models/constants.js";

async function nextSeq(key) {
  const doc = await Counter.findOneAndUpdate(
    { key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return doc.seq;
}

async function peekSeq(key) {
  const doc = await Counter.findOne({ key });
  return (doc?.seq || 0) + 1;
}

const pad = (n, w = 4) => String(n).padStart(w, "0");

// ---------------------------------------------------------------- employee IDs

const KIND_PREFIX = { teacher: "T", staff: "S" };

/**
 * Unique, human-readable employee ID per school: <SCHOOLCODE>-T-0001.
 * The counter is atomic, so two principals/delegates adding people at the
 * same moment can never get the same ID.
 */
export async function nextEmployeeId(schoolId, kind) {
  const school = await School.findById(schoolId).select("schoolCode");
  const code = (school?.schoolCode || "EMP").toUpperCase();
  const seq = await nextSeq(`emp:${schoolId}:${kind}`);
  return `${code}-${KIND_PREFIX[kind] || "E"}-${pad(seq)}`;
}

// ------------------------------------------------------------- institution code

const TYPE_PREFIX = { SCHOOL: "SCH", COLLEGE: "COL", UNIVERSITY: "UNI", COACHING: "COA", OTHER: "INS" };
const STOP = new Set(["the", "of", "and", "for", "a", "an", "in", "at", "&"]);

/** 2-4 letter initials from the name, skipping filler words ("The Greenwood High School" -> GHS). */
export function initialsOf(name) {
  const words = String(name || "")
    .replace(/[^A-Za-z0-9\s&-]/g, " ")
    .split(/[\s-]+/)
    .filter(Boolean)
    .filter((w) => !STOP.has(w.toLowerCase()));
  if (!words.length) return "XXX";
  let letters = words.map((w) => w[0].toUpperCase()).join("");
  if (letters.length < 3) letters = (words[0] + (words[1] || "")).replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase();
  return letters.slice(0, 4).padEnd(3, "X");
}

function codeBase(name, type) {
  const t = INSTITUTION_TYPES.includes(type) ? type : "SCHOOL";
  return `${TYPE_PREFIX[t]}-${initialsOf(name)}`;
}

/** Preview of the code the next institution with this name/type would get. */
export async function previewSchoolCode(name, type) {
  const base = codeBase(name, type);
  let seq = await peekSeq(`school:${base}`);
  // Skip any that already exist (e.g. codes typed by hand in older data).
  for (let i = 0; i < 20; i++) {
    const candidate = `${base}-${pad(seq, 3)}`;
    // eslint-disable-next-line no-await-in-loop
    if (!(await School.exists({ schoolCode: candidate }))) return candidate;
    seq++;
  }
  return `${base}-${pad(seq, 3)}`;
}

/** Reserve and return the next institution code: <TYPE>-<INITIALS>-<SEQ>, e.g. SCH-GHS-001. */
export async function generateSchoolCode(name, type) {
  const base = codeBase(name, type);
  for (let i = 0; i < 20; i++) {
    // eslint-disable-next-line no-await-in-loop
    const seq = await nextSeq(`school:${base}`);
    const candidate = `${base}-${pad(seq, 3)}`;
    // eslint-disable-next-line no-await-in-loop
    if (!(await School.exists({ schoolCode: candidate }))) return candidate;
  }
  throw new Error("Could not generate a unique institution code");
}
