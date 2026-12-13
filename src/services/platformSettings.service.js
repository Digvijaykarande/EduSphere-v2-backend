import PlatformSettings from "../models/PlatformSettings.js";
import { MODULE_KEYS } from "../models/constants.js";

let cache = null;
let cachedAt = 0;
const TTL_MS = 10_000;

/** Platform settings singleton (created on first read). Cached for 10 s. */
export async function getPlatformSettings({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cachedAt < TTL_MS) return cache;
  let doc = await PlatformSettings.findOne({ key: "platform" });
  if (!doc) {
    try {
      doc = await PlatformSettings.create({ key: "platform" });
    } catch {
      doc = await PlatformSettings.findOne({ key: "platform" }); // lost a race
    }
  }
  cache = doc;
  cachedAt = Date.now();
  return doc;
}

export function invalidatePlatformSettings() {
  cache = null;
  cachedAt = 0;
}

/** Full boolean map of modules (unknown keys dropped, missing = enabled). */
export function normalizeModules(input = {}) {
  const out = {};
  for (const k of MODULE_KEYS) out[k] = input?.[k] !== false;
  return out;
}

/** Defaults for a brand new institution, from the platform settings. */
export async function newSchoolDefaults() {
  const s = await getPlatformSettings();
  const d = s.defaultSubscription || {};
  const validUntil =
    d.plan === "TRIAL" && d.trialDays > 0
      ? new Date(Date.now() + d.trialDays * 86_400_000)
      : null;
  return {
    modules: normalizeModules(s.defaultModules),
    subscription: {
      plan: d.plan || "TRIAL",
      validUntil,
      maxStudents: d.maxStudents || 0,
      maxTeachers: d.maxTeachers || 0,
    },
  };
}
