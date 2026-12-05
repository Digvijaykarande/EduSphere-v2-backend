import { z } from "zod";

const oid = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
export const idParam = oid;

const page = z.coerce.number().int().min(1).default(1);
const limit = (max = 50, def = 20) => z.coerce.number().int().min(1).max(max).default(def);

// ---------- points requests ----------
export const createRequestSchema = z
  .object({
    teacherId: oid,
    categoryId: oid.nullable().optional(),
    label: z.string().trim().min(2, "Describe what you did (at least 2 characters)").max(40, "Keep the reason under 40 characters").optional(),
    note: z.string().trim().max(300, "Note is too long (max 300 characters)").optional().default(""),
  })
  .superRefine((d, ctx) => {
    if (!d.categoryId && !d.label) {
      ctx.addIssue({ code: "custom", path: ["label"], message: "Pick a category or describe what you did" });
    }
  });

export const requestListQuery = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]).optional(),
  page,
  limit: limit(50, 20),
});

export const approveSchema = z.object({
  points: z.coerce
    .number()
    .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "Use at most 2 decimal places")
    .refine((n) => n > 0 && n <= 1000, "Points must be between 0 and 1000")
    .optional(),
  note: z.string().trim().max(200).optional().default(""),
});

export const rejectSchema = z.object({
  note: z.string().trim().max(200).optional().default(""),
});

// ---------- teacher feedback ----------
const star = z.coerce.number().int().min(1, "Choose 1 to 5").max(5, "Choose 1 to 5");

export const feedbackSchema = z.object({
  teacherId: oid,
  overall: star,
  clarity: star.optional(),
  engagement: star.optional(),
  support: star.optional(),
  comment: z.string().trim().max(500, "Comment is too long (max 500 characters)").optional().default(""),
});

export const principalFeedbackQuery = z.object({
  period: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  page,
  limit: limit(100, 30),
});
