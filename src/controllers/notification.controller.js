import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { listMyNotifications, markRead, markAllRead } from "../services/notification.service.js";

export const list = asyncHandler(async (req, res) =>
  ApiResponse.success(res, "Notifications", await listMyNotifications(req.user, { limit: req.query.limit })));

export const read = asyncHandler(async (req, res) => {
  await markRead(req.user, String(req.params.id));
  return ApiResponse.success(res, "Marked as read");
});

export const readAll = asyncHandler(async (req, res) => {
  await markAllRead(req.user);
  return ApiResponse.success(res, "All marked as read");
});
