import { Router } from "express";
import { protect } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";
import { ROLES } from "../models/constants.js";
import { hasPermission, requirePermission } from "../middleware/permission.middleware.js";
import * as c from "../controllers/accounts.controller.js";

/**
 * Teacher / Student / Staff account management ("Insert" page).
 *
 * Mounted at /api/school BEFORE the SCHOOL-only school router, because some
 * of these routes are shared with faculty:
 *   - Principal (SCHOOL): everything.
 *   - Teacher: create / view / edit / reset-password for THEIR OWN students
 *     only (scoping enforced in the service); teacher & staff lists come
 *     back empty. Cannot delete accounts.
 *   - Everyone else: 403.
 */
const router = Router();

// The platform admin manages institutions via /api/admin, never their data.
const principal = authorizeRoles(ROLES.SCHOOL);
// Principal, teachers (own students only) and any teacher/staff holding MANAGE_ACCOUNTS.
const principalOrTeacher = (req, res, next) =>
  req.user.role === ROLES.SCHOOL ||
  req.user.role === ROLES.TEACHER ||
  hasPermission(req.user, "MANAGE_ACCOUNTS")
    ? next()
    : authorizeRoles(ROLES.SCHOOL)(req, res, next);
// Principal or a delegate (teacher OR staff) holding MANAGE_ACCOUNTS.
const manager = requirePermission("MANAGE_ACCOUNTS");

// Helpers for forms: real classes/sections and the subject catalogue.
router.get("/section-options", protect, principalOrTeacher, c.sectionOptions);
router.get(
  "/subjects",
  protect,
  (req, res, next) =>
    hasPermission(req.user, "MANAGE_ACCOUNTS") || hasPermission(req.user, "MANAGE_ACADEMICS")
      ? next()
      : authorizeRoles(ROLES.SCHOOL)(req, res, next),
  c.subjectCatalog
);

// Teachers
router.post("/teachers", protect, manager, c.createTeacher);
router.get("/teachers", protect, principalOrTeacher, c.getTeachers);
router.patch("/teachers/:slug", protect, manager, c.updateTeacher);
router.delete("/teachers/:slug", protect, principal, c.deleteTeacher);
router.post("/teachers/:slug/reset-password", protect, manager, c.resetTeacherPassword);

// Students
router.post("/students", protect, principalOrTeacher, c.createStudent);
router.get("/students", protect, principalOrTeacher, c.getStudents);
router.patch("/students/:slug", protect, principalOrTeacher, c.updateStudent);
router.delete("/students/:slug", protect, principal, c.deleteStudent);
router.post("/students/:slug/reset-password", protect, principalOrTeacher, c.resetStudentPassword);

// Staff
router.post("/staff", protect, manager, c.createStaff);
router.get("/staff", protect, principalOrTeacher, c.getStaff);
router.patch("/staff/:slug", protect, manager, c.updateStaff);
router.delete("/staff/:slug", protect, principal, c.deleteStaff);
router.post("/staff/:slug/reset-password", protect, manager, c.resetStaffPassword);

// Granting authorities is the principal's alone.
router.put("/teachers/:slug/permissions", protect, principal, c.setTeacherPermissions);
router.put("/staff/:slug/permissions", protect, principal, c.setStaffPermissions);

export default router;
