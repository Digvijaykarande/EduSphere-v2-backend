import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  createTeacherSchema,
  createStudentSchema,
  createStaffSchema,
  updateTeacherSchema,
  updateStudentSchema,
  updateStaffSchema,
} from "../validations/school.validation.js";
import {
  createTeacherAccount,
  createStudentAccount,
  createStaffAccount,
  getSchoolTeachers,
  getSchoolStudents,
  getSchoolStaff,
  removeTeacherAccount,
  removeStudentAccount,
  removeStaffAccount,
  updateTeacherAccount,
  updateStudentAccount,
  updateStaffAccount,
  resetAccountPassword,
  setAccountPermissions,
  getSectionOptions,
} from "../services/school.service.js";
import { getSubjectCatalog } from "../services/structure.service.js";

const slugParam = (req) => String(req.params.slug || "");

const createdMessage = (who, r) =>
  r.emailSent
    ? `${who} created. Verification email sent to contact email.`
    : `${who} created, but the e-mail could not be sent. Share the login ID and password from the credentials table.`;

export const createTeacher = asyncHandler(async (req, res) => {
  const data = createTeacherSchema.parse(req.body);
  const result = await createTeacherAccount(req.user, data);
  return ApiResponse.success(res, createdMessage("Teacher", result), result, 201);
});
export const getTeachers = asyncHandler(async (req, res) => {
  const { search, page, limit } = req.query;
  return ApiResponse.success(res, "Teachers retrieved", await getSchoolTeachers(req.user, { search, page, limit }));
});
export const updateTeacher = asyncHandler(async (req, res) => {
  const teacher = await updateTeacherAccount(req.user, slugParam(req), updateTeacherSchema.parse(req.body));
  return ApiResponse.success(res, "Teacher updated", { teacher });
});
export const deleteTeacher = asyncHandler(async (req, res) => {
  const result = await removeTeacherAccount(req.user, slugParam(req));
  return ApiResponse.success(res, result.message);
});

export const createStudent = asyncHandler(async (req, res) => {
  const data = createStudentSchema.parse(req.body);
  const result = await createStudentAccount(req.user, data);
  return ApiResponse.success(res, createdMessage("Student", result), result, 201);
});
export const getStudents = asyncHandler(async (req, res) => {
  const { search, page, limit } = req.query;
  return ApiResponse.success(res, "Students retrieved", await getSchoolStudents(req.user, { search, page, limit }));
});
export const updateStudent = asyncHandler(async (req, res) => {
  const student = await updateStudentAccount(req.user, slugParam(req), updateStudentSchema.parse(req.body));
  return ApiResponse.success(res, "Student updated", { student });
});
export const deleteStudent = asyncHandler(async (req, res) => {
  const result = await removeStudentAccount(req.user, slugParam(req));
  return ApiResponse.success(res, result.message);
});

export const createStaff = asyncHandler(async (req, res) => {
  const data = createStaffSchema.parse(req.body);
  const result = await createStaffAccount(req.user, data);
  return ApiResponse.success(res, createdMessage("Staff member", result), result, 201);
});
export const getStaff = asyncHandler(async (req, res) => {
  const { search, page, limit, staffType } = req.query;
  return ApiResponse.success(res, "Staff retrieved", await getSchoolStaff(req.user, { search, page, limit, staffType }));
});
export const updateStaff = asyncHandler(async (req, res) => {
  const staff = await updateStaffAccount(req.user, slugParam(req), updateStaffSchema.parse(req.body));
  return ApiResponse.success(res, "Staff updated", { staff });
});
export const deleteStaff = asyncHandler(async (req, res) => {
  const result = await removeStaffAccount(req.user, slugParam(req));
  return ApiResponse.success(res, result.message);
});

// POST /api/school/<kind>/:slug/reset-password  ->  new temporary password
const resetFor = (kind) =>
  asyncHandler(async (req, res) => {
    const result = await resetAccountPassword(req.user, kind, slugParam(req));
    return ApiResponse.success(res, "Temporary password issued. The user must change it on next login.", result);
  });
export const resetTeacherPassword = resetFor("teacher");
export const resetStudentPassword = resetFor("student");
export const resetStaffPassword = resetFor("staff");

const permsFor = (kind) =>
  asyncHandler(async (req, res) => {
    const list = Array.isArray(req.body?.permissions) ? req.body.permissions.map(String) : [];
    const result = await setAccountPermissions(req.user, kind, slugParam(req), list);
    return ApiResponse.success(res, "Permissions updated", result);
  });
export const setTeacherPermissions = permsFor("teacher");
export const setStaffPermissions = permsFor("staff");

export const sectionOptions = asyncHandler(async (req, res) =>
  ApiResponse.success(res, "Section options", await getSectionOptions(req.user)));

export const subjectCatalog = asyncHandler(async (req, res) =>
  ApiResponse.success(res, "Subjects", { subjects: await getSubjectCatalog(req.user.schoolId) }));
