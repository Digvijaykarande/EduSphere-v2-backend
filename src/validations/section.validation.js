import { z } from "zod";

const objectId = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid id format");

// --- Section ---

export const createSectionSchema = z.object({
  gradeClass: z.string().min(1, "Grade / Class is required"),
  section: z.string().min(1, "Section is required"),
  classTeacherId: objectId,
  room: z.string().optional().default(""),
  seatCapacity: z.number().int().positive().optional().default(40),
  subjects: z.array(z.string()).optional().default([]),
});

export const updateSectionSchema = createSectionSchema.partial().extend({
  isActive: z.boolean().optional(),
});

// --- TeacherAssignment ---

const roleEnum = z.enum(["SUBJECT_TEACHER", "CLASS_TEACHER", "MENTOR", "CO_TEACHER"]);

export const createAssignmentSchema = z.object({
  teacherId: objectId,
  sectionId: objectId,
  roles: z.array(roleEnum).min(1).optional().default(["SUBJECT_TEACHER"]),
  subjects: z.array(z.string().trim().min(1).max(60)).max(30).optional().default([]),
});

export const updateAssignmentSchema = z.object({
  roles: z.array(roleEnum).min(1).optional(),
  subjects: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  isActive: z.boolean().optional(),
});
