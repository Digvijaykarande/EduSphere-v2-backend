import { z } from "zod";

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

export const createDepartmentSchema = z.object({
  name: z.string().trim().min(1, "Department name is required").max(80),
  code: z.string().trim().max(20).optional().default(""),
  headName: z.string().trim().max(80).optional().default(""),
  description: z.string().trim().max(300).optional().default(""),
});

export const updateDepartmentSchema = createDepartmentSchema.partial();

export const createCourseSchema = z.object({
  name: z.string().trim().min(1, "Course name is required").max(80),
  code: z.string().trim().max(20).optional().default(""),
  departmentId: objectId.optional().nullable(),
  duration: z.string().trim().max(40).optional().default(""),
  description: z.string().trim().max(300).optional().default(""),
});

export const updateCourseSchema = createCourseSchema.partial();

export const createClassCatalogSchema = z.object({
  name: z.string().trim().min(1, "Class name is required").max(40),
  divisions: z
    .array(z.string().trim().min(1).max(10))
    .min(1, "Select at least one division"),
});