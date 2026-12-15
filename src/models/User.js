import mongoose from "mongoose";
import { ROLES, PERMISSION_KEYS } from "./constants.js";
import { uniqueSlug } from "../utils/slug.js";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    // `email` is the login alias. For principal-provisioned users this is a
    // generated `<first>.<last>.<uid>@edusphere.app` style address. It is NEVER
    // used to send mail — that's `contactEmail`'s job.
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    contactEmail: {
      type: String,
      default: null,
      lowercase: true,
      trim: true,
      index: true,
    },
    password: {
      type: String,
      required: true,
      select: false,
    },
    // AES-256-GCM encrypted copy of the current password, for the principal /
    // assigned-faculty "reveal password" feature (see utils/credentialVault.js).
    // Never returned by default; only the account-listing service reads it.
    passwordEnc: {
      type: String,
      default: null,
      select: false,
    },
    // Extra authorities delegated by the principal (teachers / staff only).
    permissions: {
      type: [String],
      enum: PERMISSION_KEYS,
      default: [],
    },
    // Self-service profile fields (everything else comes from the role profile).
    profile: {
      phone: { type: String, default: "", trim: true, maxlength: 20 },
      address: { type: String, default: "", trim: true, maxlength: 300 },
      bio: { type: String, default: "", trim: true, maxlength: 500 },
      avatarUrl: { type: String, default: "", trim: true, maxlength: 500 },
      // Used by principals / admins who have no Teacher or Staff record.
      department: { type: String, default: "", trim: true, maxlength: 80 },
      reportingTo: { type: String, default: "", trim: true, maxlength: 80 },
      qualification: { type: String, default: "", trim: true, maxlength: 120 },
      experience: { type: String, default: "", trim: true, maxlength: 40 },
    },
    role: {
      type: String,
      enum: Object.values(ROLES),
      required: true,
      index: true,
    },
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      default: null,
      index: true,
    },
    // Globally-unique public identifier (e.g. `usr_8a3f9b2c`). Used in URLs
    // and as a stable external id. NEVER used as login.
    slug: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
      default: null,
    },
    // Set on email-verification success. Until then, login is rejected.
    emailVerified: {
      type: Boolean,
      default: false,
      index: true,
    },
    // For STUDENT/TEACHER users this points at the role-specific document
    // (Student or Teacher) once it's created — that happens on verify-email.
    roleProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      refPath: "roleProfileModel",
      default: null,
    },
    roleProfileModel: {
      type: String,
      enum: ["Student", "Teacher", "Staff", null],
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    // sha256 hash of the raw token; raw value is in the email.
    verificationToken: {
      type: String,
      default: null,
      select: false,
    },
    verificationExpires: {
      type: Date,
      default: null,
    },
    // sha256 hash of the raw token; raw value is in the email.
    resetPasswordTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    resetPasswordExpires: {
      type: Date,
      default: null,
    },
    // Used by principal-invite flow to stash role-specific fields until
    // verify-email runs. Cleared once consumed.
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    lastLogin: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

/**
 * Generate a unique `usr_<8hex>` slug. Retries on E11000 collision.
 * Slugs are NEVER recycled — once allocated, the User row keeps it forever.
 */
userSchema.statics.generateUniqueUserSlug = async function () {
  return uniqueSlug(this, "usr");
};

export default mongoose.models.User || mongoose.model("User", userSchema);
