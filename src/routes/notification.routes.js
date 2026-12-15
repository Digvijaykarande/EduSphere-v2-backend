import { Router } from "express";
import { protect } from "../middleware/auth.middleware.js";
import * as c from "../controllers/notification.controller.js";

const router = Router();
router.use(protect);
router.get("/", c.list);
router.post("/read-all", c.readAll);
router.post("/:id/read", c.read);

export default router;
