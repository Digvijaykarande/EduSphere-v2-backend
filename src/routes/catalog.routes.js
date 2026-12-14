import { Router } from "express";
import { protect } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";
import { ROLES } from "../models/constants.js";
import * as c from "../controllers/catalog.controller.js";

/**
 * Director-managed lists (departments, courses, qualifications, roles, classes).
 * Mounted at /api/school/catalog BEFORE the SCHOOL-only school router.
 *   GET    /                  -> all lists with usage counts
 *   POST   /classes           -> { name, divisions: ["A", ...] }
 *   DELETE /classes/:name     -> remove class by name
 *   POST   /:kind             -> { name }
 *   PATCH  /:kind             -> { from, to }
 *   DELETE /:kind?name=...
 */
const router = Router();

const principal = authorizeRoles(ROLES.SCHOOL);
const principalOrTeacher = authorizeRoles(ROLES.SCHOOL, ROLES.TEACHER);

router.get("/", protect, principalOrTeacher, c.getCatalog);
router.post("/classes", protect, principal, c.addClassCatalogItem);
router.delete("/classes/:name", protect, principal, c.deleteClassCatalogItem);
router.post("/:kind", protect, principal, c.addCatalogItem);
router.patch("/:kind", protect, principal, c.renameCatalogItem);
router.delete("/:kind", protect, principal, c.deleteCatalogItem);

export default router;