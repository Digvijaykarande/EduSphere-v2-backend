import { ApiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import * as v from "../validations/admin.validation.js";
import * as svc from "../services/admin.service.js";

const slug = (req) => String(req.params.slug || "");
const ok = (res, msg, data, status) => ApiResponse.success(res, msg, data, status);

export const catalog = asyncHandler(async (_req, res) => ok(res, "Catalog", svc.getCatalog()));
export const overview = asyncHandler(async (_req, res) => ok(res, "Overview", await svc.getOverview()));

// Schools
export const previewCode = asyncHandler(async (req, res) => ok(res, "Code preview", await svc.previewCode({ name: req.query.name, type: req.query.type })));
export const listSchools = asyncHandler(async (req, res) => ok(res, "Institutions", await svc.listSchools(req.query)));
export const getSchool = asyncHandler(async (req, res) => ok(res, "Institution", await svc.getSchoolDetail(slug(req))));
export const createSchool = asyncHandler(async (req, res) => {
  const result = await svc.createSchool(req, v.createSchoolSchema.parse(req.body));
  return ok(res, result.emailSent ? "Institution created. Credentials e-mailed to the principal." : "Institution created. E-mail could not be sent - share the credentials shown.", result, 201);
});
export const updateSchool = asyncHandler(async (req, res) =>
  ok(res, "Institution updated", { school: await svc.updateSchool(req, slug(req), v.updateSchoolSchema.parse(req.body)) }));
export const setSchoolStatus = asyncHandler(async (req, res) => {
  const { active, reason } = v.schoolStatusSchema.parse(req.body);
  return ok(res, active ? "Institution activated" : "Institution suspended", { school: await svc.setSchoolStatus(req, slug(req), active, reason) });
});
export const deleteSchool = asyncHandler(async (req, res) => {
  const { confirmCode } = v.deleteSchoolSchema.parse(req.body);
  const r = await svc.deleteSchool(req, slug(req), confirmCode);
  return ok(res, r.message, r);
});
export const resetPrincipalPassword = asyncHandler(async (req, res) =>
  ok(res, "Temporary password issued", await svc.resetPrincipalPassword(req, slug(req))));
export const updatePrincipal = asyncHandler(async (req, res) =>
  ok(res, "Principal updated", { principal: await svc.updatePrincipal(req, slug(req), v.updatePrincipalSchema.parse(req.body)) }));

// Users
export const listUsers = asyncHandler(async (req, res) => ok(res, "Users", await svc.listUsers(req.query)));
export const setUserStatus = asyncHandler(async (req, res) => {
  const { active } = v.userStatusSchema.parse(req.body);
  return ok(res, active ? "User activated" : "User deactivated", await svc.setUserStatus(req, slug(req), active));
});
export const resetUserPassword = asyncHandler(async (req, res) =>
  ok(res, "Temporary password issued", await svc.resetUserPassword(req, slug(req))));

// Admins
export const listAdmins = asyncHandler(async (_req, res) => ok(res, "Admins", await svc.listAdmins()));
export const createAdmin = asyncHandler(async (req, res) =>
  ok(res, "Admin created", await svc.createAdmin(req, v.createAdminSchema.parse(req.body)), 201));

// Settings & audit
export const getSettings = asyncHandler(async (_req, res) => ok(res, "Settings", { settings: await svc.getSettings() }));
export const updateSettings = asyncHandler(async (req, res) =>
  ok(res, "Settings saved", { settings: await svc.updateSettings(req, v.updateSettingsSchema.parse(req.body)) }));
export const listAudit = asyncHandler(async (req, res) => ok(res, "Audit log", await svc.listAudit(req.query)));
