import crypto from "crypto";
import { hashPassword, comparePassword } from "../lib/bcrypt.js";
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefresh,
} from "../lib/jwt.js";
import { hashToken, generateRawToken } from "../utils/tokens.js";
import AppError from "../utils/AppError.js";
import { sendPasswordResetEmail } from "../utils/email.js";
import { decryptCredential, encryptCredential } from "../utils/credentialVault.js";
import { createRoleProfile } from "./roleProfile.service.js";
import { getPlatformSettings, newSchoolDefaults } from "./platformSettings.service.js";
import env from "../config/env.js";
import User from "../models/User.js";
import School from "../models/School.js";
import RefreshToken from "../models/RefreshToken.js";
import { ROLES, RESET_TTL_MS } from "../models/constants.js";

// A valid bcrypt hash of a random value, used to equalise login timing when
// the account doesn't exist.
const DUMMY_HASH =
  "$2a$10$qLgRRiHrlFfsenQ/plXEberwNNbjb7wBZacaBiaRX8XaULpBsi.j6";

/* ===========================
   Helpers
=========================== */

/**
 * If a user still carries an unconsumed invite payload and has no role
 * profile, create the profile now. Idempotent.
 */
export async function ensureRoleProfile(user) {
  const invite = user.metadata && user.metadata.invitePayload;
  if (invite && invite.roleModel && !user.roleProfileId) {
    const profile = await createRoleProfile(user, invite);
    user.roleProfileId = profile._id;
    user.roleProfileModel = invite.roleModel;
    // Legacy invites kept the temp password in plain text inside the invite
    // payload: move it into the encrypted vault and drop the plain copy.
    if (invite.tempPassword && !user.passwordEnc) {
      user.passwordEnc = encryptCredential(invite.tempPassword);
    }
    if (user.metadata) delete user.metadata.invitePayload;
    user.markModified("metadata");
    await user.save();
  }
  return user;
}

/**
 * Issue an access + refresh token pair, persist the refresh row, and return
 * the raw tokens. Callers wrap in cookie helpers / response object.
 */
async function issueTokenPair(user, { ua = "", ip = "" } = {}) {
  const accessToken = generateAccessToken({
    sub: user._id.toString(),
    role: user.role,
    schoolId: user.schoolId ? user.schoolId.toString() : null,
    slug: user.slug,
  });
  const { token: refreshToken, jti } = generateRefreshToken({
    sub: user._id.toString(),
  });
  const refreshHash = hashToken(refreshToken);

  await RefreshToken.create({
    tokenHash: refreshHash,
    userId: user._id,
    jti,
    expiresAt: new Date(Date.now() + env.JWT_REFRESH_TTL_MS),
    ua,
    ip,
  });

  return { accessToken, refreshToken };
}

/**
 * What to keep in the password vault when a user chooses their own password.
 * Default: nothing (a self-chosen password is the user's secret; the
 * principal can issue a fresh temporary password instead). Set
 * VAULT_USER_CHOSEN_PASSWORDS=true to keep the new password readable.
 */
function keptCopy(newPassword) {
  return process.env.VAULT_USER_CHOSEN_PASSWORDS === "true"
    ? encryptCredential(newPassword)
    : null;
}

/* ===========================
   Register School & Admin
=========================== */
export async function registerSchoolService(data, reqMeta = {}) {
  const platform = await getPlatformSettings();
  if (!platform.allowPublicSchoolRegistration) {
    throw new AppError(
      "Self-registration is closed. Please contact the platform administrator to onboard your institution.",
      403
    );
  }
  const defaults = await newSchoolDefaults();
  const emailExists = await User.findOne({ email: data.email.toLowerCase() });
  if (emailExists) {
    throw new AppError("Email already registered", 400);
  }

  const codeExists = await School.findOne({
    schoolCode: data.schoolCode.toUpperCase(),
  });
  if (codeExists) {
    throw new AppError("School code already exists", 400);
  }

  const domainExists = await School.findOne({
    emailDomain: data.emailDomain.toLowerCase(),
  });
  if (domainExists) {
    throw new AppError("Email domain already registered", 400);
  }

  const hashedPassword = await hashPassword(data.password);
  const userSlug = await User.generateUniqueUserSlug();

  // The principal's User.email is their REAL email at registration time.
  // (Note: principals are not assigned an alias here — they self-asserted the
  // email at registration. Moving to an alias later is a separate iteration.)
  const user = await User.create({
    name: data.name,
    slug: userSlug,
    email: data.email.toLowerCase(),
    contactEmail: data.email.toLowerCase(),
    password: hashedPassword,
    role: ROLES.SCHOOL,
    // Principal self-asserts registration — not gated behind email
    // verification in this iteration (flagged as future work).
    emailVerified: true,
    mustChangePassword: false,
  });

  let school;
  try {
    const schoolSlug = await School.generateUniqueSchoolSlug();
    school = await School.create({
      slug: schoolSlug,
      schoolName: data.schoolName,
      schoolCode: data.schoolCode,
      emailDomain: data.emailDomain,
      owner: user._id,
      modules: defaults.modules,
      subscription: defaults.subscription,
    });

    user.schoolId = school._id;
    await user.save();
  } catch (err) {
    // Don't leave an orphan principal account behind (it would block
    // re-registration with the same e-mail).
    await User.findByIdAndDelete(user._id).catch(() => {});
    if (school) await School.findByIdAndDelete(school._id).catch(() => {});
    throw err;
  }

  const tokens = await issueTokenPair(user, reqMeta);
  const userObject = user.toObject();
  delete userObject.password;

  return {
    ...tokens,
    user: userObject,
    school,
  };
}

/* ===========================
   Login
=========================== */
export async function loginUserService(identifier, password, reqMeta = {}) {
  // Identifier may be either the login alias (`User.email`) or the contact
  // email. Either way the same password set on the account works.
  const lookup = String(identifier || "").trim().toLowerCase();
  // Prefer an exact login-alias match. A contact e-mail is only accepted when
  // it identifies exactly ONE account (the same e-mail can exist in several
  // schools / for siblings, and must never log you into the wrong account).
  const populateSchool = (q) =>
    q.select("+password").populate("schoolId", "schoolName emailDomain schoolCode isActive institutionType subscription modules");
  let user = await populateSchool(User.findOne({ email: lookup }));
  if (!user) {
    const byContact = await populateSchool(User.find({ contactEmail: lookup }).limit(2));
    user = byContact.length === 1 ? byContact[0] : null;
  }

  // Always run one bcrypt comparison (even for unknown users) so response
  // time doesn't reveal whether an account exists, and check the password
  // BEFORE any status message so "deactivated"/"unverified" can't be used
  // to enumerate accounts.
  const hashToCompare = user?.password || DUMMY_HASH;
  const isMatch = await comparePassword(String(password || ""), hashToCompare);
  if (!user || !isMatch) {
    throw new AppError("Invalid email or password", 401);
  }

  if (!user.isActive) {
    throw new AppError(
      "Your account has been deactivated. Please contact your school administrator.",
      403
    );
  }

  if (user.role !== ROLES.SUPER_ADMIN) {
    const platform = await getPlatformSettings();
    if (platform.maintenanceMode) {
      throw new AppError(platform.maintenanceMessage || "The platform is under maintenance.", 503);
    }
  }

  if (user.schoolId && typeof user.schoolId === "object") {
    if (user.schoolId.isActive === false) {
      throw new AppError(
        "This institution's account has been suspended. Please contact the platform administrator.",
        403
      );
    }
    const until = user.schoolId.subscription?.validUntil;
    if (user.role !== ROLES.SUPER_ADMIN && until && new Date(until).getTime() < Date.now()) {
      throw new AppError(
        "This institution's subscription has expired. Please contact the platform administrator.",
        403
      );
    }
  }

  // Optional e-mail verification gate (REQUIRE_EMAIL_VERIFICATION=true).
  if (env.REQUIRE_EMAIL_VERIFICATION && !user.emailVerified) {
    throw new AppError(
      "Please verify your email first. Check your inbox for the verification link.",
      401
    );
  }

  // Legacy invites created before profiles were provisioned at invite time:
  // materialise the Student/Teacher/Staff profile now.
  await ensureRoleProfile(user);

  if (
    user.role !== ROLES.SCHOOL &&
    user.role !== ROLES.SUPER_ADMIN &&
    !user.roleProfileId
  ) {
    throw new AppError(
      "Your profile is still being set up. Please contact your school administrator.",
      401
    );
  }

  user.lastLogin = new Date();
  await user.save();

  const tokens = await issueTokenPair(user, reqMeta);

  const userObject = user.toObject();
  delete userObject.password;
  delete userObject.passwordEnc;
  delete userObject.metadata;
  if (userObject.schoolId && typeof userObject.schoolId === "object") {
    userObject.school = { ...userObject.schoolId, name: userObject.schoolId.schoolName };
    userObject.emailDomain = userObject.schoolId.emailDomain;
    userObject.schoolId = userObject.schoolId._id;
  }

  return {
    ...tokens,
    user: userObject,
    mustChangePassword: user.mustChangePassword,
  };
}

/* ===========================
   Email Verification
=========================== */
/**
 * Called when the user clicks the verification link. Validates the raw
 * token, marks the User verified, and (for principal-invited users)
 * materializes the role-specific Student/Teacher record from the embedded
 * `metadata.invitePayload`.
 *
 * Returns the same shape as login so the client can auto-sign-in.
 */
export async function verifyEmailService({ userId, rawToken }, reqMeta = {}) {
  if (!userId || !rawToken) {
    throw new AppError("Verification link is incomplete", 400);
  }

  const tokenHash = hashToken(rawToken);
  const user = await User.findOne({
    _id: userId,
    verificationToken: tokenHash,
    verificationExpires: { $gt: new Date() },
  })
    .select("+verificationToken +passwordEnc")
    .populate("schoolId", "schoolName emailDomain schoolCode isActive institutionType subscription modules");

  if (!user) {
    throw new AppError("Invalid or expired verification link", 400);
  }
  if (!user.isActive) {
    throw new AppError("This account has been deactivated.", 403);
  }

  user.emailVerified = true;
  user.verificationToken = null;
  user.verificationExpires = null;
  await ensureRoleProfile(user);
  await user.save();

  const tokens = await issueTokenPair(user, reqMeta);
  const userObject = user.toObject();
  delete userObject.password;
  delete userObject.passwordEnc;
  delete userObject.metadata;
  if (userObject.schoolId && typeof userObject.schoolId === "object") {
    userObject.school = { ...userObject.schoolId, name: userObject.schoolId.schoolName };
    userObject.emailDomain = userObject.schoolId.emailDomain;
    userObject.schoolId = userObject.schoolId._id;
  }

  return {
    ...tokens,
    user: userObject,
    mustChangePassword: user.mustChangePassword,
    // Temp password (decrypted from the vault) so the caller can send the
    // welcome e-mail. Only present while the user has not set their own.
    plainTempPassword: user.mustChangePassword
      ? decryptCredential(user.passwordEnc)
      : null,
  };
}

/* ===========================
   Forgot / Reset Password
=========================== */
export async function forgotPasswordService(contactEmail) {
  const lookup = String(contactEmail || "").trim().toLowerCase();
  // Always respond with a generic message — don't leak whether the email exists.
  const genericMessage =
    "If an account exists with that email, password reset instructions have been sent.";

  const user = await User.findOne({ contactEmail: lookup });
  if (!user) {
    return { message: genericMessage };
  }

  const rawToken = generateRawToken();
  const tokenHash = hashToken(rawToken);

  await User.findByIdAndUpdate(user._id, {
    resetPasswordTokenHash: tokenHash,
    resetPasswordExpires: new Date(Date.now() + RESET_TTL_MS),
  });

  const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${rawToken}`;

  try {
    await sendPasswordResetEmail({
      to: user.contactEmail,
      name: user.name,
      resetUrl,
    });
  } catch (err) {
    // Same generic reply either way - a visible mail failure would reveal
    // that the account exists.
    console.error("Password reset email failed:", err.message);
  }

  const result = { message: genericMessage };
  // Explicit opt-in only (EXPOSE_DEV_RESET_TOKEN=true), never in production.
  if (env.EXPOSE_DEV_RESET_TOKEN) {
    result.devResetToken = rawToken;
  }
  return result;
}

export async function resetPasswordService(rawToken, newPassword) {
  if (!rawToken) throw new AppError("Reset token is required", 400);

  const tokenHash = hashToken(rawToken);
  const user = await User.findOne({
    resetPasswordTokenHash: tokenHash,
    resetPasswordExpires: { $gt: Date.now() },
    isActive: true,
  }).select("+password");

  if (!user) {
    throw new AppError("Invalid or expired password reset token", 400);
  }

  const hashed = await hashPassword(newPassword);
  await User.findByIdAndUpdate(user._id, {
    password: hashed,
    passwordEnc: keptCopy(newPassword),
    mustChangePassword: false,
    resetPasswordTokenHash: null,
    resetPasswordExpires: null,
  });

  // Force-revoke all refresh tokens: anyone with the old password (or anyone
  // who stole the cookie) is now logged out everywhere.
  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { revokedAt: new Date() }
  );

  return {
    message: "Password reset successfully. You can now log in with your new password.",
  };
}

/* ===========================
   Change Password
=========================== */
export async function changePasswordService(userId, oldPassword, newPassword) {
  const user = await User.findById(userId).select("+password");
  if (!user) throw new AppError("User not found", 404);

  const isMatch = await comparePassword(oldPassword, user.password);
  if (!isMatch) throw new AppError("Current password is incorrect", 400);

  const hashed = await hashPassword(newPassword);
  await User.findByIdAndUpdate(user._id, {
    password: hashed,
    passwordEnc: keptCopy(newPassword),
    mustChangePassword: false,
    resetPasswordTokenHash: null,
    resetPasswordExpires: null,
  });

  // Logout everywhere else.
  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { revokedAt: new Date() }
  );

  return { message: "Password changed successfully" };
}

/* ===========================
   Refresh (rotate)
=========================== */
export async function refreshService(rawRefreshToken, reqMeta = {}) {
  if (!rawRefreshToken) throw new AppError("Missing refresh token", 401);

  let decoded;
  try {
    decoded = verifyRefresh(rawRefreshToken);
  } catch (err) {
    throw new AppError("Invalid or expired session", 401);
  }

  const tokenHash = hashToken(rawRefreshToken);
  const stored = await RefreshToken.findOne({ tokenHash });
  if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
    // A token rotated a few seconds ago is almost always a parallel request
    // from the same browser (two tabs / two requests racing) - reject it
    // without nuking the whole session.
    const justRotated =
      stored?.revokedAt && Date.now() - new Date(stored.revokedAt).getTime() < 15_000;
    if (justRotated) {
      throw new AppError("Session refresh already in progress", 401);
    }
    // Possible token reuse → revoke ALL of this user's tokens.
    if (stored) {
      await RefreshToken.updateMany(
        { userId: stored.userId, revokedAt: null },
        { revokedAt: new Date() }
      );
    }
    throw new AppError("Session expired or revoked", 401);
  }

  const user = await User.findById(decoded.sub).populate(
    "schoolId",
    "schoolName emailDomain schoolCode isActive institutionType subscription modules"
  );
  if (!user || !user.isActive) {
    throw new AppError("User not found or deactivated", 401);
  }

  // Rotate atomically: only ONE concurrent request may consume this token.
  const consumed = await RefreshToken.findOneAndUpdate(
    { _id: stored._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
  if (!consumed) {
    throw new AppError("Session refresh already in progress", 401);
  }

  const tokens = await issueTokenPair(user, reqMeta);

  const userObject = user.toObject();
  delete userObject.password;
  delete userObject.passwordEnc;
  delete userObject.metadata;
  if (userObject.schoolId && typeof userObject.schoolId === "object") {
    userObject.school = { ...userObject.schoolId, name: userObject.schoolId.schoolName };
    userObject.emailDomain = userObject.schoolId.emailDomain;
    userObject.schoolId = userObject.schoolId._id;
  }

  return { ...tokens, user: userObject };
}

/* ===========================
   Logout
=========================== */
export async function logoutService(rawRefreshToken) {
  if (rawRefreshToken) {
    const tokenHash = hashToken(rawRefreshToken);
    await RefreshToken.updateOne(
      { tokenHash, revokedAt: null },
      { revokedAt: new Date() }
    );
  }
  return { message: "Logged out successfully" };
}

