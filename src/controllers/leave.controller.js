import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  applyLeaveSchema,
  reviewLeaveSchema,
  leaveInboxQuerySchema,
} from "../validations/leave.validation.js";
import {
  applyForLeave,
  getMyLeaves,
  getLeaveInbox,
  approveLeave,
  denyLeave,
} from "../services/leave.service.js";
import { safeNotify, notifyRoles, notifyUsers } from "../services/notification.service.js";
import Section from "../models/Section.js";
import Teacher from "../models/Teacher.js";

export const applyLeaveHandler = asyncHandler(async (req, res) => {
  const data = applyLeaveSchema.parse(req.body);
  const leave = await applyForLeave(req.user, data);
  await safeNotify(async () => {
    const targets = [];
    if (leave.sectionId) {
      const sec = await Section.findById(leave.sectionId).select("classTeacherId");
      const t = sec && (await Teacher.findById(sec.classTeacherId).select("userId"));
      if (t) targets.push(t.userId);
    }
    const payload = { type: "leave", title: `New leave request from ${req.user.name}`, body: leave.reason || "", link: "/dashboard/attendance" };
    await notifyUsers(req.user.schoolId, targets, payload, req.user._id);
    await notifyRoles(req.user.schoolId, ["SCHOOL"], payload, req.user._id);
  });
  return ApiResponse.success(res, "Leave application submitted", { leave }, 201);
});

export const getMyLeavesHandler = asyncHandler(async (req, res) => {
  const leaves = await getMyLeaves(req.user);
  return ApiResponse.success(res, "Your leave history retrieved", { leaves });
});

export const getLeaveInboxHandler = asyncHandler(async (req, res) => {
  const query = leaveInboxQuerySchema.parse(req.query);
  const leaves = await getLeaveInbox(req.user, query);
  return ApiResponse.success(res, "Leave inbox retrieved", { leaves });
});

export const approveLeaveHandler = asyncHandler(async (req, res) => {
  const { reviewerNote } = reviewLeaveSchema.parse(req.body);
  const leave = await approveLeave(req.user, req.params.slug, reviewerNote);
  await safeNotify(() => notifyUsers(req.user.schoolId, [leave.applicantUserId], { type: "leave", title: "Your leave request was approved", body: reviewerNote || "", link: "/dashboard/attendance" }));
  return ApiResponse.success(res, "Leave approved", { leave });
});

export const denyLeaveHandler = asyncHandler(async (req, res) => {
  const { reviewerNote } = reviewLeaveSchema.parse(req.body);
  const leave = await denyLeave(req.user, req.params.slug, reviewerNote);
  await safeNotify(() => notifyUsers(req.user.schoolId, [leave.applicantUserId], { type: "leave", title: "Your leave request was declined", body: reviewerNote || "", link: "/dashboard/attendance" }));
  return ApiResponse.success(res, "Leave denied", { leave });
});
