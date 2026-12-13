/**
 * Strips MongoDB operator injection from user input. Any object key that
 * starts with "$" or contains "." is removed from req.body / req.query /
 * req.params, so `{ "email": { "$ne": null } }` or `?search[$regex]=.*`
 * can never reach a Mongoose query.
 */
function clean(value, depth = 0) {
  if (depth > 20) return undefined;
  if (Array.isArray(value)) return value.map((v) => clean(v, depth + 1));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k.startsWith("$") || k.includes(".")) continue;
      out[k] = clean(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function sanitizeInput(req, _res, next) {
  if (req.body) req.body = clean(req.body);
  if (req.query) {
    const q = clean(req.query);
    for (const k of Object.keys(req.query)) delete req.query[k];
    Object.assign(req.query, q);
  }
  if (req.params) req.params = clean(req.params);
  next();
}
