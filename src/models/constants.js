export const ROLES = {
  SUPER_ADMIN: "SUPER_ADMIN",
  SCHOOL: "SCHOOL",
  TEACHER: "TEACHER",
  STUDENT: "STUDENT",
  STAFF: "STAFF",
};

// Sub-types for the generic STAFF role (non-teaching staff). Kept separate
// from ROLES because these are all the SAME User.role ("STAFF") — this enum
// only distinguishes the Staff.staffType field.
export const STAFF_TYPES = {
  LAB_ASSISTANT: "LAB_ASSISTANT",
  LIBRARIAN: "LIBRARIAN",
  CASHIER: "CASHIER",
  ACCOUNTANT: "ACCOUNTANT",
  RECEPTIONIST: "RECEPTIONIST",
  OFFICE_CLERK: "OFFICE_CLERK",
  OTHER: "OTHER",
};

export const STAFF_TYPE_LABELS = {
  LAB_ASSISTANT: "Lab Assistant",
  LIBRARIAN: "Librarian",
  CASHIER: "Cashier",
  ACCOUNTANT: "Accountant",
  RECEPTIONIST: "Receptionist",
  OFFICE_CLERK: "Office Clerk",
  OTHER: "Other Staff",
};

// Institution kinds a tenant can be. Drives default terminology on the client.
export const INSTITUTION_TYPES = ["SCHOOL", "COLLEGE", "UNIVERSITY", "COACHING", "OTHER"];

// Commercial plan labels (purely descriptive; limits live on the school).
export const PLANS = ["TRIAL", "FREE", "BASIC", "STANDARD", "PREMIUM", "ENTERPRISE"];

// Feature modules the platform admin can switch on/off per institution.
// A module that is missing from School.modules counts as ENABLED.
export const MODULES = {
  attendance: { label: "Attendance", description: "Daily attendance marking and reports" },
  leave: { label: "Leave Management", description: "Leave requests and approvals" },
  assignments: { label: "Assignments", description: "Homework, submissions and grading" },
  exams: { label: "Exams & Results", description: "Exam scheduling, marks and gradebook" },
  academics: { label: "Academics", description: "Timetable, syllabus, study material, diary" },
  events: { label: "Events & Calendar", description: "Institution calendar and events" },
  classPerformance: { label: "Class Performance", description: "Points, leaderboards and requests" },
  teacherFeedback: { label: "Teacher Feedback", description: "Student feedback about teachers" },
};
export const MODULE_KEYS = Object.keys(MODULES);

export const MESSAGES = {
  LOGIN_SUCCESS: "Login successful",
  REGISTER_SUCCESS: "Registration successful",
  INVALID_CREDENTIALS: "Invalid email or password",
  UNAUTHORIZED: "Unauthorized",
  FORBIDDEN: "Access denied",
};

// Token TTLs are read from env.js so they remain configurable. We expose them
// here as named constants for use in services that don't already import env.
export const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000; // 24h
export const RESET_TTL_MS = 60 * 60 * 1000; // 1h
