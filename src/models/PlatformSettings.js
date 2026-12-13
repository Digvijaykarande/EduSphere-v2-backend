import mongoose from "mongoose";
import { MODULE_KEYS, PLANS } from "./constants.js";

const defaultModules = Object.fromEntries(MODULE_KEYS.map((k) => [k, true]));

/**
 * Singleton document (key = "platform") holding platform-wide switches that
 * the super admin controls from the Admin > Platform Settings screen.
 */
const platformSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "platform", unique: true, immutable: true },
    platformName: { type: String, default: "EduSphere", trim: true, maxlength: 60 },
    tagline: { type: String, default: "Run your whole institution from one place", trim: true, maxlength: 120 },
    supportEmail: { type: String, default: "", trim: true, lowercase: true },
    supportPhone: { type: String, default: "", trim: true },

    // When false, POST /api/auth/register-school is closed and ONLY the
    // platform admin can create institutions.
    allowPublicSchoolRegistration: { type: Boolean, default: false },

    maintenanceMode: { type: Boolean, default: false },
    maintenanceMessage: {
      type: String,
      default: "EduSphere is undergoing scheduled maintenance. Please try again shortly.",
      maxlength: 300,
    },

    // Defaults applied to every NEW institution.
    defaultModules: { type: mongoose.Schema.Types.Mixed, default: () => ({ ...defaultModules }) },
    defaultSubscription: {
      plan: { type: String, enum: PLANS, default: "TRIAL" },
      trialDays: { type: Number, default: 30, min: 0, max: 3650 },
      maxStudents: { type: Number, default: 0, min: 0 },
      maxTeachers: { type: Number, default: 0, min: 0 },
    },

    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

export default mongoose.models.PlatformSettings ||
  mongoose.model("PlatformSettings", platformSettingsSchema);
