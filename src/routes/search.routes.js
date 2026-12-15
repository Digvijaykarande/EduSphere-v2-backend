import { Router } from "express";
import { protect } from "../middleware/auth.middleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiResponse } from "../utils/apiResponse.js";
import { globalSearch } from "../services/search.service.js";

const router = Router();
router.use(protect);
router.get(
  "/",
  asyncHandler(async (req, res) => ApiResponse.success(res, "Search results", await globalSearch(req.user, req.query.q)))
);
export default router;
