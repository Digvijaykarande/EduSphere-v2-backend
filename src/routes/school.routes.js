import { Router } from "express";
import { getSchool, updateSchool, getStructure } from "../controllers/school.controller.js";
import {
  createSectionHandler,
  getSections,
  getSection,
  updateSectionHandler,
  deleteSectionHandler,
} from "../controllers/section.controller.js";
import {
  createAssignmentHandler,
  getAssignmentsHandler,
  updateAssignmentHandler,
  deleteAssignmentHandler,
} from "../controllers/teacherAssignment.controller.js";
import {
  principalUpsertSlotHandler,
  principalDeleteSlotHandler,
  getSectionTimetableHandler,
  getTeacherTimetableHandler,
} from "../controllers/timetable.controller.js";
import {
  createWingHandler,
  getWingsHandler,
  updateWingHandler,
  deleteWingHandler,
  reorderWingsHandler,
} from "../controllers/wing.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import { authorizeRoles } from "../middleware/role.middleware.js";
import { requirePermission } from "../middleware/permission.middleware.js";
import { ROLES } from "../models/constants.js";

const router = Router();

// All routes need a signed-in user. Academic planning is open to the
// principal and to anyone the principal delegated MANAGE_ACADEMICS to;
// the institution profile stays principal-only (see bottom).
router.use(protect);
const academics = requirePermission("MANAGE_ACADEMICS");

// Teacher / student / staff account management lives in accounts.routes.js
// (shared with faculty for their own students).

// Sections (Class 10 - Section A, etc.) — identified by slug.
router.post("/sections", academics, createSectionHandler);
router.get("/sections", academics, getSections);
router.get("/sections/:slug", academics, getSection);
router.patch("/sections/:slug", academics, updateSectionHandler);
router.delete("/sections/:slug", academics, deleteSectionHandler);

// Teacher-to-class-subject allocation — the "Allocate Teacher to Class" form.
// Identified by Mongo _id since these rows are never surfaced by slug in the UI.
router.post("/assignments", academics, createAssignmentHandler);
router.get("/assignments", academics, getAssignmentsHandler);
router.patch("/assignments/:id", academics, updateAssignmentHandler);
router.delete("/assignments/:id", academics, deleteAssignmentHandler);

// Timetable — principal builds a teacher's schedule (from Teacher Allocation)
// or a section's schedule (from Class & Subject Maintenance).
router.post("/timetable/slots", academics, principalUpsertSlotHandler);
router.delete("/timetable/slots/:id", academics, principalDeleteSlotHandler);
router.get("/timetable/section/:sectionId", academics, getSectionTimetableHandler);
router.get("/timetable/teacher/:teacherId", academics, getTeacherTimetableHandler);

// Academic Structure wings (Primary Wing, Secondary Wing, etc.)
router.post("/wings", academics, createWingHandler);
router.get("/wings", academics, getWingsHandler);
router.patch("/wings/:slug", academics, updateWingHandler);
router.delete("/wings/:slug", academics, deleteWingHandler);
router.post("/wings/reorder", academics, reorderWingsHandler);

// School profile.
router.get("/structure", academics, getStructure);

// Institution profile: principal only.
router.get("/profile", authorizeRoles(ROLES.SCHOOL), getSchool);
router.patch("/profile", authorizeRoles(ROLES.SCHOOL), updateSchool);

export default router;