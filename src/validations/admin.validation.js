import { z } from "zod";
import { INSTITUTION_TYPES, PLANS, MODULE_KEYS } from "../models/constants.js";

const str = (max, min = 0) => z.string().trim().min(min).max(max);
const email = z.string().trim().toLowerCase().email("Invalid email address").max(120);

const moduleFlags = z
  .record(z.string(), z.boolean())
  .refine((o) => Object.keys(o).every((k) => MODULE_KEYS.includes(k)), "Unknown module key");

const subscription = z.object({
  plan: z.enum(PLANS).optional(),
  validUntil: z
    .union([z.string().trim(), z.null()])
    .refine((v) => v === null || v === "" || !Number.isNaN(Date.parse(v)), "Invalid date")
    .optional(),
  maxStudents: z.coerce.number().int().min(0).max(1_000_000).optional(),
  maxTeachers: z.coerce.number().int().min(0).max(1_000_000).optional(),
});

const domain = z
  .string()
  .trim()
  .toLowerCase()
  .max(100)
  .regex(/^(?!-)[a-z0-9.-]+\.[a-z]{2,}$/, "Email domain must be valid (e.g. greenwood.edu)");

export const createSchoolSchema = z.object({
  schoolName: str(120, 3),
  schoolCode: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[A-Za-z0-9_-]+$/, "School code may only contain letters, numbers, - and _")
    .transform((v) => v.toUpperCase()),
  emailDomain: domain,
  institutionType: z.enum(INSTITUTION_TYPES).default("SCHOOL"),
  phone: str(20).optional(),
  address: str(300).optional(),
  city: str(80).optional(),
  state: str(80).optional(),
  country: str(80).optional(),
  website: str(200).optional(),
  subscription: subscription.optional(),
  modules: moduleFlags.optional(),
  adminNotes: str(1000).optional(),
  principal: z.object({
    name: str(100, 2),
    contactEmail: email,
  }),
});

export const updateSchoolSchema = z
  .object({
    schoolName: str(120, 3),
    phone: str(20),
    address: str(300),
    city: str(80),
    state: str(80),
    country: str(80),
    website: str(200),
    logo: str(500),
    institutionType: z.enum(INSTITUTION_TYPES),
    subscription,
    modules: moduleFlags,
    adminNotes: str(1000),
  })
  .partial();

export const schoolStatusSchema = z.object({
  active: z.boolean(),
  reason: str(300).optional(),
});

export const deleteSchoolSchema = z.object({
  confirmCode: z.string().trim().min(1, "Type the school code to confirm"),
});

export const updatePrincipalSchema = z
  .object({ name: str(100, 2), contactEmail: email })
  .partial();

export const userStatusSchema = z.object({ active: z.boolean() });

export const createAdminSchema = z.object({
  name: str(100, 2),
  email,
});

export const updateSettingsSchema = z
  .object({
    platformName: str(60, 2),
    tagline: str(120),
    supportEmail: z.union([email, z.literal("")]),
    supportPhone: str(30),
    allowPublicSchoolRegistration: z.boolean(),
    maintenanceMode: z.boolean(),
    maintenanceMessage: str(300),
    defaultModules: moduleFlags,
    defaultSubscription: z.object({
      plan: z.enum(PLANS).optional(),
      trialDays: z.coerce.number().int().min(0).max(3650).optional(),
      maxStudents: z.coerce.number().int().min(0).max(1_000_000).optional(),
      maxTeachers: z.coerce.number().int().min(0).max(1_000_000).optional(),
    }),
  })
  .partial();
