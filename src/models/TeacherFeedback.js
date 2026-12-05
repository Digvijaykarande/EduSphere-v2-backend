import mongoose from "mongoose";

const rating = { type: Number, min: 1, max: 5, default: null };

// Student feedback about a teacher. The student's identity is stored (the
// principal can see it) but is never returned by any teacher-facing query.
// One entry per student + teacher + month; resubmitting in the same month edits it.
const teacherFeedbackSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    sectionId: { type: mongoose.Schema.Types.ObjectId, ref: "Section", required: true },
    period: { type: String, required: true, match: /^\d{4}-\d{2}$/ }, // YYYY-MM
    overall: { type: Number, min: 1, max: 5, required: true },
    clarity: rating,
    engagement: rating,
    support: rating,
    comment: { type: String, default: "", trim: true, maxlength: 500 },
  },
  { timestamps: true }
);

teacherFeedbackSchema.index({ studentId: 1, teacherId: 1, period: 1 }, { unique: true });
teacherFeedbackSchema.index({ schoolId: 1, teacherId: 1, createdAt: -1 });

export default mongoose.models.TeacherFeedback || mongoose.model("TeacherFeedback", teacherFeedbackSchema);
