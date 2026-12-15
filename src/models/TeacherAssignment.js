import mongoose from "mongoose";
import { ASSIGNMENT_ROLE_KEYS } from "./constants.js";

const teacherAssignmentSchema = new mongoose.Schema(
  {
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Teacher",
      required: true,
      index: true,
    },
    sectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Section",
      required: true,
      index: true,
    },
    // Subjects this teacher is assigned to teach *for this section*.
    // e.g. a teacher may teach Math+Science for 10-A and only History for 9-B
    // — each is a separate TeacherAssignment row.
    // What this teacher is to the section. One row per (teacher, section), so
    // a teacher can be e.g. SUBJECT_TEACHER + MENTOR for the same class.
    roles: {
      type: [String],
      enum: ASSIGNMENT_ROLE_KEYS,
      default: ["SUBJECT_TEACHER"],
    },
    // Subjects only matter for teaching roles; a pure mentor / class teacher
    // row has none.
    subjects: {
      type: [String],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

teacherAssignmentSchema.pre("validate", function (next) {
  const teaches = this.roles.includes("SUBJECT_TEACHER") || this.roles.includes("CO_TEACHER");
  if (teaches && (!this.subjects || this.subjects.length === 0)) {
    return next(new Error("At least one subject is required for a teaching role"));
  }
  if (!this.roles || this.roles.length === 0) {
    return next(new Error("At least one role is required"));
  }
  next();
});

// One row per (teacher, section) — subjects list is merged/updated in place
// rather than allowing duplicate rows for the same pair.
teacherAssignmentSchema.index({ teacherId: 1, sectionId: 1 }, { unique: true });

export default mongoose.models.TeacherAssignment ||
  mongoose.model("TeacherAssignment", teacherAssignmentSchema);
