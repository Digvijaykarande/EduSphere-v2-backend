import { Router } from "express";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { getPlatformSettings } from "../services/platformSettings.service.js";

const router = Router();

// Non-sensitive platform info the login / register screens may need.
router.get(
  "/config",
  asyncHandler(async (_req, res) => {
    const s = await getPlatformSettings();
    return ApiResponse.success(res, "Platform config", {
      platformName: s.platformName,
      tagline: s.tagline,
      supportEmail: s.supportEmail,
      supportPhone: s.supportPhone,
      allowPublicSchoolRegistration: s.allowPublicSchoolRegistration,
      maintenanceMode: s.maintenanceMode,
      maintenanceMessage: s.maintenanceMessage,
    });
  })
);

export default router;
