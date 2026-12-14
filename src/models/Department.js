import mongoose from "mongoose";
import { uniqueSlug } from "../utils/slug.js";

const departmentSchema = new mongoose.Schema(
  {
    slug: { type: String, unique: true, sparse: true, index: true, default: null },
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    code: { type: String, trim: true, uppercase: true, default: "" },
    // Head of Department - free text (e.g. "Mrs. Patil")
    headName: { type: String, trim: true, default: "" },
    description: { type: String, trim: true, default: "" },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

departmentSchema.index({ schoolId: 1, isActive: 1 });

departmentSchema.statics.generateUniqueDepartmentSlug = async function () {
  return uniqueSlug(this, "dep");
};

export default mongoose.models.Department || mongoose.model("Department", departmentSchema);
