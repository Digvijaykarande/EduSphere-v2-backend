import multer from "multer";
import AppError from "../utils/AppError.js";

const storage = multer.memoryStorage();

const ALLOWED_MIME_PREFIXES = ["image/", "application/pdf", "application/msword",
  "application/vnd.openxmlformats-officedocument", "application/vnd.ms-excel",
  "application/vnd.ms-powerpoint", "text/plain"];

function fileFilter(req, file, cb) {
  // SVG can carry scripts (stored XSS when opened directly) - never accept it.
  if (/svg/i.test(file.mimetype) || /\.svg$/i.test(file.originalname || "")) {
    return cb(new AppError("SVG files are not allowed", 400));
  }
  const allowed = ALLOWED_MIME_PREFIXES.some((p) => file.mimetype.startsWith(p));
  if (!allowed) {
    return cb(new AppError(`Unsupported file type: ${file.mimetype}`, 400));
  }
  cb(null, true);
}

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB per file
    files: 5,
  },
});
