import { ZodError } from "zod";
import multer from "multer";

export const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  let statusCode = err.statusCode || 500;
  let message = err.message || "Internal Server Error";
  let errors = null;

  if (err instanceof ZodError) {
    statusCode = 400;
    message = err.errors[0]?.message
      ? `Validation Error: ${err.errors[0].message}`
      : "Validation Error";
    errors = err.errors.map((e) => ({
      field: e.path.join("."),
      message: e.message,
    }));
  } else if (err instanceof multer.MulterError) {
    statusCode = 400;
    message =
      err.code === "LIMIT_FILE_SIZE"
        ? "File too large (max 15 MB per file)."
        : err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE"
        ? "Too many files (max 5 per upload)."
        : `Upload error: ${err.message}`;
  } else if (err.code === 11000) {
    statusCode = 400;
    const key = Object.keys(err.keyValue || err.keyPattern || {})[0] || "field";
    message = `Duplicate value entered for '${key}'. Please use another value.`;
  } else if (err.name === "CastError") {
    statusCode = 400;
    message = `Invalid value for '${err.path}'`;
  } else if (err.name === "ValidationError" && err.errors) {
    statusCode = 400;
    message = Object.values(err.errors)[0]?.message || "Validation Error";
  } else if (err.type === "entity.parse.failed") {
    statusCode = 400;
    message = "Malformed JSON body";
  } else if (err.type === "entity.too.large") {
    statusCode = 413;
    message = "Request body too large";
  } else if (err.name === "JsonWebTokenError") {
    statusCode = 401;
    message = "Invalid authentication token";
  } else if (err.name === "TokenExpiredError") {
    statusCode = 401;
    message = "Authentication token expired";
  }

  if (statusCode >= 500) {
    console.error("SERVER ERROR:", req.method, req.originalUrl, err);
    // Never leak internals (stack traces, DB errors, SMTP details) in production.
    if (process.env.NODE_ENV === "production") message = "Internal Server Error";
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(errors && { errors }),
  });
};
