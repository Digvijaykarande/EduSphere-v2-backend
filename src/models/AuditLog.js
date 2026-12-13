import mongoose from "mongoose";

/**
 * Append-only trail of sensitive platform-admin actions
 * (school created/suspended/deleted, password resets, settings changes...).
 */
const auditLogSchema = new mongoose.Schema(
  {
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    actorName: { type: String, default: "" },
    actorRole: { type: String, default: "" },
    action: { type: String, required: true, index: true }, // e.g. "school.create"
    targetType: { type: String, default: "" }, // "school" | "user" | "settings" | ...
    targetId: { type: String, default: "" },
    targetLabel: { type: String, default: "" }, // human readable, survives deletion
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", default: null, index: true },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
    ip: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
auditLogSchema.index({ createdAt: -1 });

export default mongoose.models.AuditLog || mongoose.model("AuditLog", auditLogSchema);
