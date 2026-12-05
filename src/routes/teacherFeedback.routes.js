import { Router } from "express";
import { protect } from "../middleware/auth.middleware.js";
import { authorizeRoles as authorize } from "../middleware/role.middleware.js";
import * as x from "../controllers/performanceExtras.controller.js";

const router = Router();
router.use(protect);

// Student: rate the teachers of their own class.
router.get("/student/options", authorize("STUDENT"), x.feedbackOptionsHandler);
router.put("/student", authorize("STUDENT"), x.submitFeedbackHandler);

// Teacher: anonymous aggregate only (see teacherFeedback.service.js).
router.get("/teacher/summary", authorize("TEACHER"), x.teacherFeedbackHandler);

// Principal: everything, including who wrote it.
router.get("/school/overview", authorize("SCHOOL"), x.schoolOverviewHandler);
router.get("/school/teachers/:teacherId", authorize("SCHOOL"), x.schoolTeacherFeedbackHandler);

export default router;
