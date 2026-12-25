const Notification = require("../models/notification");
const User = require("../models/user");
const { toUser } = require("./realtime");

async function notify(userIds, { type, title, body = "", complaint = null }) {
  const unique = [...new Set(userIds.filter(Boolean).map(String))];
  if (!unique.length) return;
  const created = await Notification.insertMany(
    unique.map((user) => ({ user, type, title, body, complaint }))
  );
  for (const item of created) toUser(item.user, "notification", item.toObject());
}

async function adminIds() {
  const admins = await User.find({ role: "admin", active: true }, { _id: 1 }).lean();
  return admins.map((admin) => admin._id);
}

// The assignee hears about it. Without one, the admins do.
async function notifyOwner(complaint, message, { exclude = null } = {}) {
  const owners = complaint.assignee ? [complaint.assignee._id || complaint.assignee] : await adminIds();
  await notify(
    owners.filter((id) => String(id) !== String(exclude)),
    { ...message, complaint: complaint._id }
  );
}

module.exports = { notify, notifyOwner, adminIds };
