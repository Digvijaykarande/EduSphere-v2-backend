import mongoose from "mongoose";
import { uniqueSlug } from "../utils/slug.js";
import { INSTITUTION_TYPES, PLANS } from "./constants.js";

const schoolSchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
      default: null,
    },
    schoolName: {
      type: String,
      required: true,
      trim: true,
    },
    schoolCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    emailDomain: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      default: "",
    },
    address: {
      type: String,
      default: "",
    },
    logo: {
      type: String,
      default: "",
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },

    // ---- Multi-tenant configuration (managed by the platform admin) ----
    institutionType: {
      type: String,
      enum: INSTITUTION_TYPES,
      default: "SCHOOL",
    },
    city: { type: String, default: "", trim: true },
    state: { type: String, default: "", trim: true },
    country: { type: String, default: "", trim: true },
    website: { type: String, default: "", trim: true },
    // Commercial plan + hard limits. 0 = unlimited. validUntil null = no expiry.
    subscription: {
      plan: { type: String, enum: PLANS, default: "TRIAL" },
      validUntil: { type: Date, default: null },
      maxStudents: { type: Number, default: 0, min: 0 },
      maxTeachers: { type: Number, default: 0, min: 0 },
    },
    // Feature flags: { attendance: true, exams: false, ... }. Missing = enabled.
    modules: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Why it was suspended / internal remarks. Never shown to the school.
    suspendedReason: { type: String, default: "" },
    adminNotes: { type: String, default: "" },
    // Director-managed lists used by the Insert > Teacher / Student / Staff forms.
    catalog: {
      departments: { type: [String], default: [] },
      courses: { type: [String], default: [] },
      qualifications: { type: [String], default: [] },
      roles: { type: [String], default: [] },
      classes: {
        type: [
          {
            name: { type: String, required: true, trim: true },
            divisions: { type: [String], default: [] },
            _id: false,
          },
        ],
        default: [],
      },
      seeded: { type: Boolean, default: false },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

schoolSchema.statics.generateUniqueSchoolSlug = async function () {
  return uniqueSlug(this, "sch");
};

export default mongoose.models.School || mongoose.model("School", schoolSchema);