import mongoose from "mongoose";

// A student asking a teacher to (re)consider points they feel were missed.
// Approving creates a normal PerformanceEvent; the request keeps a link to it.
const performanceRequestSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: "Section", required: true },
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: "PerformanceCategory", default: null },
    // Snapshots: what the student asked for. points is null for custom
    // requests; the teacher chooses the value when approving.
    label: { type: String, required: true, trim: true, maxlength: 40 },
    points: { type: Number, default: null },
    dedupeKey: { type: String, required: true },
    note: { type: String, default: "", trim: true, maxlength: 300 },
    studentName: { type: String, default: "" },
    rollNumber: { type: String, default: "" },
    status: { type: String, enum: ["PENDING", "APPROVED", "REJECTED", "CANCELLED"], default: "PENDING" },
    resolvedAt: { type: Date, default: null },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    teacherNote: { type: String, default: "", trim: true, maxlength: 200 },
    awardedPoints: { type: Number, default: null },
    eventId: { type: mongoose.Schema.Types.ObjectId, ref: "PerformanceEvent", default: null },
  },
  { timestamps: true }
);

performanceRequestSchema.index({ teacherId: 1, status: 1, createdAt: -1 });
performanceRequestSchema.index({ studentId: 1, createdAt: -1 });
// One open request per student/teacher/reason, enforced by the database.
performanceRequestSchema.index(
  { studentId: 1, teacherId: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { status: "PENDING" } }
);

export default mongoose.models.PerformanceRequest ||
  mongoose.model("PerformanceRequest", performanceRequestSchema);
