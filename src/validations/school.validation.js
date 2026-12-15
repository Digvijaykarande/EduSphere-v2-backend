import { z } from "zod";
import { STAFF_TYPES } from "../models/constants.js";

const contactEmail = z
  .string()
  .email("Invalid email address")
  .transform((v) => v.toLowerCase().trim());

// --- Teacher ---

export const createTeacherSchema = z.object({
  contactEmail,
<<<<<<< HEAD
  employeeId: z.string().trim().max(30).optional(), // ignored: IDs are generated automatically
=======
  employeeId: z.string().trim().min(1).max(30).optional(),
>>>>>>> 698c565fe4e1c9d358d10a72dc9aa467febb9d87
  firstName: z.string().trim().min(1, "First name is required").max(60),
  lastName: z.string().trim().min(1, "Last name is required").max(60),
  gender: z.enum(["Male", "Female", "Other"]).optional(),
  phone: z.string().trim().max(20).optional(),
  qualification: z.string().trim().max(100).optional(),
  permissions: z.array(z.string()).max(10).optional(),
  experience: z.coerce.number().min(0).max(60).optional(),
  subjects: z.array(z.string().trim().max(50)).max(30).optional(),
  department: z.string().trim().max(60).optional(),
});

export const updateTeacherSchema = createTeacherSchema.partial().extend({
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

// --- Student ---

export const createStudentSchema = z.object({
  contactEmail,
  rollNumber: z.string().trim().min(1, "Roll number is required").max(30),
  firstName: z.string().trim().min(1, "First name is required").max(60),
  lastName: z.string().trim().min(1, "Last name is required").max(60),
  fatherName: z.string().trim().max(60).optional(),
  middleName: z.string().trim().max(60).optional(),
  motherName: z.string().trim().max(100).optional(),
  gradeClass: z.string().trim().min(1, "Grade / Class is required").max(20),
  section: z.string().trim().max(12).optional().default("A"),
  gender: z.enum(["Male", "Female", "Other"]).optional(),
  dateOfBirth: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Invalid date").optional(),
  parentName: z.string().trim().max(100).optional(),
  parentPhone: z.string().trim().max(20).optional(),
  address: z.string().trim().max(300).optional(),
  assignedTeacherId: z.string().optional().nullable(),
});

export const updateStudentSchema = createStudentSchema.partial().extend({
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

// --- Staff (non-teaching: lab assistant, librarian, cashier, etc.) ---

export const createStaffSchema = z
  .object({
    contactEmail,
<<<<<<< HEAD
    employeeId: z.string().trim().max(30).optional(), // ignored: IDs are generated automatically
=======
    employeeId: z.string().trim().min(1).max(30).optional(),
>>>>>>> 698c565fe4e1c9d358d10a72dc9aa467febb9d87
    firstName: z.string().trim().min(1, "First name is required").max(60),
    lastName: z.string().trim().min(1, "Last name is required").max(60),
    staffType: z
      .enum(Object.values(STAFF_TYPES), {
        errorMap: () => ({ message: "Select a valid staff role" }),
      })
      .optional(),
    customTitle: z.string().trim().max(120).optional(),
    gender: z.enum(["Male", "Female", "Other"]).optional(),
    phone: z.string().trim().max(20).optional(),
    qualification: z.string().trim().max(100).optional(),
    experience: z.coerce.number().min(0).max(60).optional(),
    department: z.string().trim().max(60).optional(),
    permissions: z.array(z.string()).max(10).optional(),
  })
  .refine(
    (data) => {
      const resolvedType = data.staffType || STAFF_TYPES.OTHER;
      return (
        resolvedType !== STAFF_TYPES.OTHER ||
        (data.customTitle && data.customTitle.trim().length > 0)
      );
    },
    {
      message: "Please specify the staff title",
      path: ["customTitle"],
    }
  );

export const updateStaffSchema = z.object({
  employeeId: z.string().trim().min(1).max(30).optional(),
  contactEmail: contactEmail.optional(),
  firstName: z.string().trim().min(1).max(60).optional(),
  lastName: z.string().trim().min(1).max(60).optional(),
  staffType: z.enum(Object.values(STAFF_TYPES)).optional(),
  customTitle: z.string().trim().max(120).optional(),
  gender: z.enum(["Male", "Female", "Other"]).optional(),
  phone: z.string().trim().max(20).optional(),
  qualification: z.string().trim().max(100).optional(),
  experience: z.coerce.number().min(0).max(60).optional(),
  department: z.string().trim().max(60).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

// --- School profile ---

export const updateSchoolProfileSchema = z.object({
  schoolName: z.string().trim().min(3).max(120).optional(),
  phone: z.string().trim().max(20).optional(),
  address: z.string().trim().max(300).optional(),
  logo: z.string().trim().max(500).refine((v) => v === "" || /^https:\/\//i.test(v), "Logo must be an https URL").optional(),
});