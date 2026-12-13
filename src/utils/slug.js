import crypto from "crypto";

/**
 * Generate a slug of the form `<prefix>_<8-hex>` using 32 bits of randomness.
 * At ~100K records the collision probability per pair is ~2.3e-8; the caller
 * is expected to retry on E11000 if uniqueness must be enforced (see the
 * `generateUnique*Slug` statics on each model).
 */
export function generateSlug(prefix = "usr") {
  return `${prefix}_${crypto.randomBytes(4).toString("hex")}`;
}

/**
 * Return a slug that is not yet used by `Model`. The candidate that was
 * checked is the one returned (earlier per-model versions generated a second,
 * unchecked slug after the existence check).
 */
export async function uniqueSlug(Model, prefix, field = "slug") {
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = generateSlug(prefix);
    // eslint-disable-next-line no-await-in-loop
    const exists = await Model.exists({ [field]: candidate });
    if (!exists) return candidate;
  }
  // Extreme collision pressure: use a longer suffix.
  return `${generateSlug(prefix)}${crypto.randomBytes(4).toString("hex")}`;
}
