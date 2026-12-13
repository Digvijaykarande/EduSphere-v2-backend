import { Router } from "express";
import { protect } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";
import { ROLES } from "../models/constants.js";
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
const principalOrTeacher = authorizeRoles(ROLES.SCHOOL, ROLES.TEACHER);

// Teachers
router.post("/teachers", protect, principal, c.createTeacher);
router.get("/teachers", protect, principalOrTeacher, c.getTeachers);
router.patch("/teachers/:slug", protect, principal, c.updateTeacher);
router.delete("/teachers/:slug", protect, principal, c.deleteTeacher);
router.post("/teachers/:slug/reset-password", protect, principal, c.resetTeacherPassword);

// Students
router.post("/students", protect, principalOrTeacher, c.createStudent);
router.get("/students", protect, principalOrTeacher, c.getStudents);
router.patch("/students/:slug", protect, principalOrTeacher, c.updateStudent);
router.delete("/students/:slug", protect, principal, c.deleteStudent);
router.post("/students/:slug/reset-password", protect, principalOrTeacher, c.resetStudentPassword);

// Staff
router.post("/staff", protect, principal, c.createStaff);
router.get("/staff", protect, principalOrTeacher, c.getStaff);
router.patch("/staff/:slug", protect, principal, c.updateStaff);
router.delete("/staff/:slug", protect, principal, c.deleteStaff);
router.post("/staff/:slug/reset-password", protect, principal, c.resetStaffPassword);

export default router;
