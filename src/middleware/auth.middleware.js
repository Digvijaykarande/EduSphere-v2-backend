import { verifyAccess } from "../lib/jwt.js";
import User from "../models/User.js";
import AppError from "../utils/AppError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * Cookie-only authentication. The httpOnly `access_token` cookie is the single
 * source of truth at the API edge. The Bearer-header path is gone — every
 * caller (including the Next.js route handlers we use as proxies) goes through
 * cookies now.
 */
export const protect = asyncHandler(async (req, _res, next) => {
  // Already authenticated earlier in the chain (e.g. module gate) - skip.
  if (req.user) return next();

  const token = req.cookies?.access_token;
  if (!token) {
    throw new AppError("Not authenticated", 401);
  }

  let decoded;
  try {
    decoded = verifyAccess(token);
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      throw new AppError("Session expired", 401);
    }
    throw new AppError("Invalid session", 401);
  }

  // `sub` is the userId in access tokens (see lib/jwt.js).
  const user = await User.findById(decoded.sub).populate(
    "schoolId",
    "schoolName emailDomain schoolCode isActive institutionType subscription modules"
  );

  if (!user || !user.isActive) {
    throw new AppError("User account not found or deactivated", 401);
  }

  // Tenant gate: a suspended or expired institution is locked out entirely
  // (the platform admin itself has no school and is never affected).
  const school = user.schoolId && typeof user.schoolId === "object" ? user.schoolId : null;
  if (school && user.role !== "SUPER_ADMIN") {
    if (school.isActive === false) {
      throw new AppError(
        "This institution's account has been suspended. Please contact the platform administrator.",
        403
      );
    }
    const until = school.subscription?.validUntil;
    if (until && new Date(until).getTime() < Date.now()) {
      throw new AppError(
        "This institution's subscription has expired. Please contact the platform administrator to renew.",
        403
      );
    }
  }

  req.user = user;
  next();
});