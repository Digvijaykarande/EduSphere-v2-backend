import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { updateSchoolProfileSchema } from "../validations/school.validation.js";
import { getSchoolProfile, updateSchoolProfile } from "../services/school.service.js";
import { getAcademicStructure, getSubjectCatalog as subjectCatalog } from "../services/structure.service.js";

// Teacher / student / staff account handlers live in accounts.controller.js.

export const getSchool = asyncHandler(async (req, res) => {
  const school = await getSchoolProfile(req.user.schoolId);
  return ApiResponse.success(res, "School profile retrieved", { school });
});

export const updateSchool = asyncHandler(async (req, res) => {
  const patch = updateSchoolProfileSchema.parse(req.body);
  const school = await updateSchoolProfile(req.user.schoolId, patch);
  return ApiResponse.success(res, "School profile updated", { school });
});

export const getStructure = asyncHandler(async (req, res) => {
  const structure = await getAcademicStructure(req.user.schoolId);
  return ApiResponse.success(res, "Academic structure", structure);
});

export const getSubjectCatalog = asyncHandler(async (req, res) => {
  const subjects = await subjectCatalog(req.user.schoolId);
  return ApiResponse.success(res, "Subjects", { subjects });
});
