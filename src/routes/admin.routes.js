import { Router } from "express";
import { protect } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";
import { ROLES } from "../models/constants.js";
import * as c from "../controllers/admin.controller.js";

/**
 * Platform administration (multi-tenant control plane).
 * Every route requires an authenticated SUPER_ADMIN.
 */
const router = Router();
router.use(protect, authorizeRoles(ROLES.SUPER_ADMIN));

router.get("/catalog", c.catalog);
router.get("/overview", c.overview);

router.get("/schools/preview-code", c.previewCode);
router.get("/schools", c.listSchools);
router.post("/schools", c.createSchool);
router.get("/schools/:slug", c.getSchool);
router.patch("/schools/:slug", c.updateSchool);
router.post("/schools/:slug/status", c.setSchoolStatus);
router.delete("/schools/:slug", c.deleteSchool);
router.post("/schools/:slug/principal/reset-password", c.resetPrincipalPassword);
router.patch("/schools/:slug/principal", c.updatePrincipal);

router.get("/users", c.listUsers);
router.post("/users/:slug/status", c.setUserStatus);
router.post("/users/:slug/reset-password", c.resetUserPassword);

router.get("/admins", c.listAdmins);
router.post("/admins", c.createAdmin);

router.get("/settings", c.getSettings);
router.patch("/settings", c.updateSettings);

router.get("/audit", c.listAudit);

export default router;
