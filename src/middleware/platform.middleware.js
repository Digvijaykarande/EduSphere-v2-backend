import AppError from "../utils/AppError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { protect } from "./auth.middleware.js";
import { MODULES } from "../models/constants.js";
import { getPlatformSettings } from "../services/platformSettings.service.js";

/**
 * Blocks the feature API when the platform admin has switched the module off
 * for the caller's institution. Authenticates first (idempotent), so it can be
 * mounted in front of a router.
 */
export const requireModule = (key) => [
  protect,
  (req, _res, next) => {
    if (req.user?.role === "SUPER_ADMIN") return next();
    const school = req.user?.schoolId;
    if (school && typeof school === "object" && school.modules?.[key] === false) {
      return next(
        new AppError(
          `${MODULES[key]?.label || key} is not enabled for your institution.`,
          403
        )
      );
    }
    next();
  },
];

/**
 * Maintenance mode: every API call except auth + admin + health returns 503.
 * Login itself is refused for non-admins inside the auth service.
 */
export const maintenanceGate = asyncHandler(async (req, res, next) => {
  const p = req.path;
  if (
    p === "/health" ||
    p.startsWith("/api/auth") ||
    p.startsWith("/api/admin") ||
    p.startsWith("/api/public")
  ) {
    return next();
  }
  const settings = await getPlatformSettings();
  if (!settings.maintenanceMode) return next();
  return res.status(503).json({
    success: false,
    maintenance: true,
    message: settings.maintenanceMessage || "Under maintenance",
  });
});
