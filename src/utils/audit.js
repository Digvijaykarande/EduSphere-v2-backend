import AuditLog from "../models/AuditLog.js";

/**
 * Record an admin action. Never throws - auditing must not break the request.
 * @param {import("express").Request} req
 * @param {string} action    e.g. "school.create"
 * @param {object} target    { type, id, label, schoolId }
 * @param {object} meta      extra, non-sensitive details (never passwords)
 */
export async function logAudit(req, action, target = {}, meta = {}) {
  try {
    await AuditLog.create({
      actorId: req.user?._id || null,
      actorName: req.user?.name || "",
      actorRole: req.user?.role || "",
      action,
      targetType: target.type || "",
      targetId: String(target.id || ""),
      targetLabel: target.label || "",
      schoolId: target.schoolId || null,
      meta,
      ip: req.ip || "",
    });
  } catch (err) {
    console.error("Audit log failed:", err.message);
  }
}
