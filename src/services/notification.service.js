import Notification from "../models/Notification.js";
import User from "../models/User.js";
import Student from "../models/Student.js";
import { ROLES } from "../models/constants.js";

const sid = (v) => String(v?._id || v);

/** Never let a notification problem break the action that triggered it. */
export async function safeNotify(fn) {
  try {
    await fn();
  } catch (err) {
    console.error("Notification failed:", err.message);
  }
}

export async function notifyUsers(schoolId, userIds, { type = "info", title, body = "", link = "" }, exceptUserId) {
  const ids = [...new Set((userIds || []).map(String))].filter((id) => id && id !== String(exceptUserId || ""));
  if (!ids.length) return 0;
  await Notification.insertMany(
    ids.map((userId) => ({ schoolId: sid(schoolId), userId, type, title, body, link })),
    { ordered: false }
  );
  return ids.length;
}

export async function notifyRoles(schoolId, roles, payload, exceptUserId) {
  const users = await User.find({ schoolId: sid(schoolId), role: { $in: roles }, isActive: true }).select("_id");
  return notifyUsers(schoolId, users.map((u) => u._id), payload, exceptUserId);
}

export async function notifySectionStudents(schoolId, sectionIds, payload, exceptUserId) {
  const students = await Student.find({ schoolId: sid(schoolId), sectionId: { $in: [].concat(sectionIds) }, status: "ACTIVE" }).select("userId");
  return notifyUsers(schoolId, students.map((s) => s.userId), payload, exceptUserId);
}

export async function listMyNotifications(user, { limit = 30 } = {}) {
  const [items, unread] = await Promise.all([
    Notification.find({ userId: user._id }).sort({ createdAt: -1 }).limit(Math.min(100, Number(limit) || 30)),
    Notification.countDocuments({ userId: user._id, readAt: null }),
  ]);
  return { items, unread };
}

export async function markRead(user, id) {
  await Notification.updateOne({ _id: id, userId: user._id, readAt: null }, { $set: { readAt: new Date() } });
}

export async function markAllRead(user) {
  await Notification.updateMany({ userId: user._id, readAt: null }, { $set: { readAt: new Date() } });
}

export { ROLES };
