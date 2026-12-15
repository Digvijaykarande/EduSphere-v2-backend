import AppError from "../utils/AppError.js";
import { ROLES } from "../models/constants.js";

/** Does this user hold the permission? The principal implicitly holds all of them. */
export function hasPermission(user, key) {
  if (!user) return false;
  if (user.role === ROLES.SCHOOL) return true;
  return Array.isArray(user.permissions) && user.permissions.includes(key);
}

/**
 * Allow the principal, or a teacher/staff member the principal has delegated
 * `key` to. (Platform admins manage institutions, not their data.)
 */
export const requirePermission = (key) => (req, _res, next) => {
  if (hasPermission(req.user, key)) return next();
  next(
    new AppError(
      "Forbidden: you do not have permission to do this. Ask your principal to grant it.",
      403
    )
  );
};
