import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  idParam, createRequestSchema, requestListQuery, approveSchema, rejectSchema, feedbackSchema, principalFeedbackQuery,
} from "../validations/performanceExtras.validation.js";
import * as requests from "../services/performanceRequest.service.js";
import * as feedback from "../services/teacherFeedback.service.js";

const school = (req) => req.user.schoolId;
const uid = (req) => req.user._id;

// ---- Points requests: student ----
export const requestOptionsHandler = asyncHandler(async (req, res) =>
  ApiResponse.success(res, "Options retrieved", await requests.getRequestOptions(school(req), uid(req)))
);
export const createRequestHandler = asyncHandler(async (req, res) => {
  const request = await requests.createRequest(school(req), uid(req), createRequestSchema.parse(req.body));
  return ApiResponse.success(res, "Request sent", { request }, 201);
});
export const myRequestsHandler = asyncHandler(async (req, res) =>
  ApiResponse.success(res, "Requests retrieved", await requests.listMyRequests(school(req), uid(req), requestListQuery.parse(req.query)))
);
export const cancelRequestHandler = asyncHandler(async (req, res) => {
  const request = await requests.cancelRequest(school(req), uid(req), idParam.parse(req.params.id));
  return ApiResponse.success(res, "Request cancelled", { request });
});

// ---- Points requests: teacher ----
export const teacherRequestsHandler = asyncHandler(async (req, res) =>
  ApiResponse.success(res, "Requests retrieved", await requests.listTeacherRequests(school(req), uid(req), requestListQuery.parse(req.query)))
);
export const pendingCountHandler = asyncHandler(async (req, res) =>
  ApiResponse.success(res, "Count retrieved", await requests.getPendingCount(school(req), uid(req)))
);
export const approveRequestHandler = asyncHandler(async (req, res) => {
  const request = await requests.approveRequest(school(req), uid(req), idParam.parse(req.params.id), approveSchema.parse(req.body ?? {}));
  return ApiResponse.success(res, "Request approved", { request });
});
export const rejectRequestHandler = asyncHandler(async (req, res) => {
  const request = await requests.rejectRequest(school(req), uid(req), idParam.parse(req.params.id), rejectSchema.parse(req.body ?? {}));
  return ApiResponse.success(res, "Request declined", { request });
});

// ---- Teacher feedback ----
export const feedbackOptionsHandler = asyncHandler(async (req, res) =>
  ApiResponse.success(res, "Options retrieved", await feedback.getFeedbackOptions(school(req), uid(req)))
);
export const submitFeedbackHandler = asyncHandler(async (req, res) =>
  ApiResponse.success(res, "Feedback submitted", await feedback.submitFeedback(school(req), uid(req), feedbackSchema.parse(req.body)))
);
export const teacherFeedbackHandler = asyncHandler(async (req, res) =>
  ApiResponse.success(res, "Feedback summary retrieved", await feedback.getTeacherFeedback(school(req), uid(req)))
);
export const schoolOverviewHandler = asyncHandler(async (req, res) =>
  ApiResponse.success(res, "Overview retrieved", await feedback.getSchoolOverview(school(req)))
);
export const schoolTeacherFeedbackHandler = asyncHandler(async (req, res) =>
  ApiResponse.success(
    res,
    "Feedback retrieved",
    await feedback.getTeacherFeedbackForPrincipal(school(req), idParam.parse(req.params.teacherId), principalFeedbackQuery.parse(req.query))
  )
);
