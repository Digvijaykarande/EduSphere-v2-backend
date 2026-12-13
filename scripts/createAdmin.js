/**
 * Create (or promote the credentials of) a platform admin from the command line.
 * This is how the FIRST admin is created on a fresh database.
 *
 *   npm run create-admin -- --name "Your Name" --email you@example.com --password "Str0ng!Pass"
 *
 * Omit --password to have a strong temporary one generated and printed
 * (the admin must then change it on first login).
 */
import mongoose from "mongoose";
import "../src/config/env.js";
import { connectDB } from "../src/config/mongodb.js";
import User from "../src/models/User.js";
import { ROLES } from "../src/models/constants.js";
import { hashPassword } from "../src/lib/bcrypt.js";
import { generateTempPassword } from "../src/utils/loginAlias.js";

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

const name = (arg("name") || "").trim();
const email = (arg("email") || "").trim().toLowerCase();
let password = arg("password");

if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Usage: npm run create-admin -- --name "Full Name" --email admin@example.com [--password "Str0ng!Pass"]');
  process.exit(1);
}

let generated = false;
if (!password) {
  password = generateTempPassword(14);
  generated = true;
} else if (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
  console.error("Password must be 8+ characters with an upper-case letter, a lower-case letter and a number.");
  process.exit(1);
}

await connectDB();

const existing = await User.findOne({ $or: [{ email }, { contactEmail: email }] });
if (existing) {
  console.error(`A user with ${email} already exists (role ${existing.role}). Nothing changed.`);
  await mongoose.disconnect();
  process.exit(1);
}

const user = await User.create({
  slug: await User.generateUniqueUserSlug(),
  name,
  email,
  contactEmail: email,
  password: await hashPassword(password),
  role: ROLES.SUPER_ADMIN,
  emailVerified: true,
  mustChangePassword: generated,
});

console.log("\nPlatform admin created:");
console.log(`  Name : ${user.name}`);
console.log(`  Login: ${user.email}`);
if (generated) console.log(`  Temporary password: ${password}   (change it on first login)`);
await mongoose.disconnect();
process.exit(0);
