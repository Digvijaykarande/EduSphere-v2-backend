import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import env from "./src/config/env.js";
import { connectDB } from "./src/config/mongodb.js";
import authRoutes from "./src/routes/auth.routes.js";
import schoolRoutes from "./src/routes/school.routes.js";
import teacherRoutes from "./src/routes/teacher.routes.js";
import studentRoutes from "./src/routes/student.routes.js";
import events from "./src/routes/event.routes.js";
import attendanceRoutes from "./src/routes/attendance.routes.js";
import leaveRoutes from "./src/routes/leave.routes.js";
import assignmentsRoutes from "./src/routes/assignments.routes.js";
import uploadRoutes from "./src/routes/upload.routes.js";
import examRoutes from "./src/routes/exam.routes.js";
import performanceRoutes from "./src/routes/performance.routes.js";
import teacherFeedbackRoutes from "./src/routes/teacherFeedback.routes.js";
import accountsRoutes from "./src/routes/accounts.routes.js";
import adminRoutes from "./src/routes/admin.routes.js";
import publicRoutes from "./src/routes/public.routes.js";
import searchRoutes from "./src/routes/search.routes.js";
import notificationRoutes from "./src/routes/notification.routes.js";
import {
  requireModule,
  maintenanceGate,
} from "./src/middleware/platform.middleware.js";
import { sanitizeInput } from "./src/middleware/sanitize.js";
import { errorHandler } from "./src/middleware/error.middleware.js";
import {
  loginLimiter,
  forgotPasswordLimiter,
  verifyEmailLimiter,
  registerSchoolLimiter,
} from "./src/middleware/rateLimit.js";

const app = express();

// Render (and Vercel in front of it) terminate TLS and forward requests via a
// proxy. Without this Express thinks every request is plain http / comes from
// the proxy IP, which breaks `Secure` cookies and makes the rate limiters
// treat ALL users as one IP. 2 hops = Render's proxy + the Vercel proxy.
// Hop count must match the REAL number of proxies in front of the API: too
// high and clients can spoof X-Forwarded-For to dodge the login rate limit.
// The browser talks to the API directly, so production (Render) = 1 hop.
app.set(
  "trust proxy",
  Number(
    process.env.TRUST_PROXY_HOPS ?? (env.NODE_ENV === "production" ? 1 : 0),
  ),
);

// Behind helmet — but disable CSP in dev so Next.js iframe previews + Vite
// style injections don't break. In prod, set the CSP via your CDN / hosting
// layer so you can tune it per environment.
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  }),
);

// CORS — must allow credentials so the httpOnly cookie round-trips.
// Allowed browser origins: FRONTEND_URL plus optional extra comma-separated
// origins in CORS_ORIGINS (e.g. a custom domain or a Vercel preview URL).
// Trailing slashes are stripped because the browser's Origin header never has one.
const allowedOrigins = [
  env.FRONTEND_URL,
  ...(process.env.CORS_ORIGINS || "").split(","),
]
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.use(
  cors({
    origin(origin, cb) {
      // No Origin header = server-to-server / curl / same-origin proxy.
      if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
      return cb(null, false);
    },
    credentials: true,
  }),
);

// CSRF defence. Cookies are SameSite=None in production (frontend and API are
// on different sites), so a malicious site could otherwise submit a form to
// the API with the victim's cookies. Browsers always send `Origin` on
// cross-site state-changing requests: reject any that isn't ours.
app.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin && !allowedOrigins.includes(origin.replace(/\/+$/, ""))) {
    return res
      .status(403)
      .json({ success: false, message: "Origin not allowed" });
  }
  next();
});

// Body parsers with sane size limits. The API is JSON-only (no urlencoded
// parser, which would also make cross-site form posts parseable).
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());
// Strip Mongo operators ($ne, $regex, ...) from all user input.
app.use(sanitizeInput);

// Health
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "OK",
    service: "EduSphere Backend API",
    timestamp: new Date().toISOString(),
  });
});

// Maintenance mode (503 for everything except auth/admin/public/health).
app.use(maintenanceGate);

// Public rate-limited auth endpoints.
app.use("/api/auth/login", loginLimiter);
app.use("/api/auth/forgot-password", forgotPasswordLimiter);
app.use("/api/auth/verify-email", verifyEmailLimiter);
app.use("/api/auth/register-school", registerSchoolLimiter);

// API
app.use("/api/auth", authRoutes);
app.use("/api/public", publicRoutes);
app.use("/api/search", searchRoutes);
app.use("/api/notifications", notificationRoutes);
// Platform administration (SUPER_ADMIN only - enforced inside the router).
app.use("/api/admin", adminRoutes);
// More-specific /api/school/* mounts MUST come before /api/school (schoolRoutes),
// which is gated to SCHOOL-only via a global authorizeRoles. Express matches
// app.use prefixes in order, so mounting schoolRoutes first would shadow these
// sub-paths and 403 any non-SCHOOL role (e.g. a TEACHER viewing the fees
// dashboard) before the request ever reaches the intended router.
app.use("/api/school/events", requireModule("events"), events);
// Academics (timetable / syllabus / study material / diary) live inside the
// school, teacher & student routers, so they are gated by path. Must come
// before those routers are mounted.
app.use(
  /^\/api\/(?:(?:teacher|student)\/(?:timetable|syllabus|materials|diary)|school\/timetable)/,
  requireModule("academics"),
);
// Teacher/student/staff account management is shared with faculty (own
// students only), so it is mounted before the SCHOOL-only router below.
app.use("/api/school", accountsRoutes);
app.use("/api/school", schoolRoutes);
app.use("/api/student", studentRoutes);
app.use("/api/teacher", teacherRoutes);
app.use("/api/attendance", requireModule("attendance"), attendanceRoutes);
app.use("/api/leave", requireModule("leave"), leaveRoutes);
app.use("/api/assignments", requireModule("assignments"), assignmentsRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api/exams", requireModule("exams"), examRoutes);
app.use(
  "/api/class-performance",
  requireModule("classPerformance"),
  performanceRoutes,
);
app.use(
  "/api/teacher-feedback",
  requireModule("teacherFeedback"),
  teacherFeedbackRoutes,
);

// 404
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Cannot ${req.method} ${req.originalUrl} - Route not found`,
  });
});

// Global error handler
app.use(errorHandler);

const PORT = env.PORT;

connectDB().then(async () => {
  // One-time, idempotent data fix: teacher allocations created before the
  // multi-role update have no `roles` field and would not match role filters.
  try {
    const { default: TeacherAssignment } =
      await import("./src/models/TeacherAssignment.js");
    const r = await TeacherAssignment.collection.updateMany(
      { roles: { $exists: false } },
      { $set: { roles: ["SUBJECT_TEACHER"] } },
    );
    if (r.modifiedCount)
      console.log(
        `Migrated ${r.modifiedCount} teacher allocation(s) to roles.`,
      );
  } catch (err) {
    console.warn("Allocation role migration skipped:", err.message);
  }
  app.listen(PORT, () => {
    console.log(`EduSphere Express Server running on http://localhost:${PORT}`);
    console.log(`Environment: ${env.NODE_ENV}`);
  });
});

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection:", reason);
});

export default app;
