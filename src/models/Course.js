import mongoose from "mongoose";
import { uniqueSlug } from "../utils/slug.js";

const courseSchema = new mongoose.Schema(
  {
    slug: { type: String, unique: true, sparse: true, index: true, default: null },
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    // A course belongs to one department (optional)
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Department",
      default: null,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    code: { type: String, trim: true, uppercase: true, default: "" },
    // Free text, e.g. "1 Year", "6 Months"
    duration: { type: String, trim: true, default: "" },
    description: { type: String, trim: true, default: "" },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

courseSchema.index({ schoolId: 1, isActive: 1 });

courseSchema.statics.generateUniqueCourseSlug = async function () {
  return uniqueSlug(this, "crs");
};

export default mongoose.models.Course || mongoose.model("Course", courseSchema);
