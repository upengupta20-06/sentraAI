const express = require("express");
const User = require("../models/user");
const SavedReply = require("../models/savedReply");
const AuditLog = require("../models/auditLog");
const Complaint = require("../models/complaint");
const Notification = require("../models/notification");
const { HttpError, notFound } = require("../middleware/errors");
const { requireAdmin } = require("../middleware/auth");
const { audit } = require("../services/audit");
const { getAnalytics, getOverview } = require("../services/analytics");
const { reapplySla, runInBackground } = require("../services/complaints");
const { toUser, toListItem } = require("../services/present");
const { disconnectUser } = require("../services/realtime");
const { getSettings, saveSettings } = require("../services/settings");
const { hashPassword, temporaryPassword } = require("../services/tokens");
const ai = require("../ai/client");
const schemas = require("./schemas");

const router = express.Router();

router.param("id", (req, res, next, value) => {
  next(schemas.id.safeParse(value).success ? undefined : notFound("That item"));
});

// --- Reporting ---------------------------------------------------------------

router.get("/overview", async (req, res) => {
  const overview = await getOverview(req.user._id);
  res.json({ ...overview, attention: overview.attention.map(toListItem) });
});

router.get("/analytics", async (req, res) => {
  res.json(await getAnalytics(schemas.analytics.parse(req.query)));
});

// --- Notifications -----------------------------------------------------------

router.get("/notifications", async (req, res) => {
  const [items, unread] = await Promise.all([
    Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(30).lean(),
    Notification.countDocuments({ user: req.user._id, readAt: null }),
  ]);
  res.json({
    unread,
    items: items.map(({ _id, type, title, body, complaint, readAt, createdAt }) => ({
      id: String(_id),
      type,
      title,
      body,
      complaintId: complaint && String(complaint),
      read: Boolean(readAt),
      createdAt,
    })),
  });
});

router.post("/notifications/read", async (req, res) => {
  await Notification.updateMany({ user: req.user._id, readAt: null }, { readAt: new Date() });
  res.status(204).end();
});

// --- Team --------------------------------------------------------------------

router.get("/team", async (req, res) => {
  const agents = await User.find({ active: true, role: { $in: ["admin", "agent"] } }).sort({ name: 1 }).lean();
  res.json({ items: agents.map(({ _id, name, role }) => ({ id: String(_id), name, role })) });
});

router.get("/users", requireAdmin, async (req, res) => {
  const users = await User.find().sort({ active: -1, name: 1 }).lean();
  res.json({ items: users.map(toUser) });
});

router.post("/users", requireAdmin, async (req, res) => {
  const input = schemas.newUser.parse(req.body);
  if (await User.exists({ email: input.email })) {
    throw new HttpError(409, "Someone already uses that email address.", "EMAIL_TAKEN");
  }
  const password = temporaryPassword();
  const user = await User.create({
    ...input,
    passwordHash: await hashPassword(password),
    mustChangePassword: true,
  });
  await audit(req, "user.created", { target: user.email, detail: `Role: ${user.role}` });
  res.status(201).json({ user: toUser(user), temporaryPassword: password });
});

const hasOtherAdmin = (id) => User.exists({ _id: { $ne: id }, role: "admin", active: true });

router.patch("/users/:id", requireAdmin, async (req, res) => {
  const changes = schemas.userChanges.parse(req.body);
  const user = await User.findById(req.params.id);
  if (!user) throw notFound("That person");
  const losesAdmin =
    user.role === "admin" && user.active && (changes.active === false || (changes.role && changes.role !== "admin"));
  if (losesAdmin && !(await hasOtherAdmin(user._id))) {
    throw new HttpError(409, "Keep at least one active admin.", "LAST_ADMIN");
  }

  user.set(changes);
  const changed = user.modifiedPaths().filter((path) => path in changes);
  if (changed.includes("active") || changed.includes("role")) user.tokenVersion += 1;
  await user.save();

  if (changed.includes("active") || changed.includes("role")) disconnectUser(user._id);
  if (!user.active || user.role === "viewer") {
    // Hand their open work back to the team.
    await Complaint.updateMany(
      { assignee: user._id, status: { $ne: "Resolved" } },
      { $set: { assignee: null }, $inc: { __v: 1 } }
    );
  }
  if (changed.length) {
    await audit(req, "user.updated", {
      target: user.email,
      detail: changed.map((path) => `${path}: ${user[path]}`).join(", "),
    });
  }
  res.json({ user: toUser(user) });
});

router.post("/users/:id/reset-password", requireAdmin, async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw notFound("That person");
  if (String(user._id) === String(req.user._id)) {
    throw new HttpError(400, "Change your own password from your profile.", "SELF_RESET");
  }
  const password = temporaryPassword();
  user.passwordHash = await hashPassword(password);
  user.mustChangePassword = true;
  user.tokenVersion += 1;
  await user.save();
  disconnectUser(user._id);
  await audit(req, "user.password-reset", { target: user.email });
  res.json({ temporaryPassword: password });
});

// --- Saved replies -----------------------------------------------------------

const presentReply = ({ _id, title, body, category, updatedAt }) => ({
  id: String(_id),
  title,
  body,
  category,
  updatedAt,
});

router.get("/saved-replies", async (req, res) => {
  const replies = await SavedReply.find().sort({ title: 1 }).lean();
  res.json({ items: replies.map(presentReply) });
});

router.post("/saved-replies", requireAdmin, async (req, res) => {
  const reply = await SavedReply.create(schemas.savedReply.parse(req.body));
  await audit(req, "saved-reply.created", { target: reply.title });
  res.status(201).json({ item: presentReply(reply) });
});

router.put("/saved-replies/:id", requireAdmin, async (req, res) => {
  const reply = await SavedReply.findByIdAndUpdate(req.params.id, schemas.savedReply.parse(req.body), {
    returnDocument: "after",
  });
  if (!reply) throw notFound("The saved reply");
  await audit(req, "saved-reply.updated", { target: reply.title });
  res.json({ item: presentReply(reply) });
});

router.delete("/saved-replies/:id", requireAdmin, async (req, res) => {
  const reply = await SavedReply.findByIdAndDelete(req.params.id);
  if (!reply) throw notFound("The saved reply");
  await audit(req, "saved-reply.deleted", { target: reply.title });
  res.status(204).end();
});

// --- Settings and audit log --------------------------------------------------

router.get("/settings", async (req, res) => {
  res.json({ settings: await getSettings(), aiEnabled: ai.isEnabled() });
});

router.put("/settings", requireAdmin, async (req, res) => {
  const settings = await saveSettings(schemas.settings.parse(req.body));
  await audit(req, "settings.updated");
  runInBackground(() => reapplySla(settings));
  res.json({ settings, aiEnabled: ai.isEnabled() });
});

router.get("/audit", requireAdmin, async (req, res) => {
  const { page, limit } = schemas.auditQuery.parse(req.query);
  const [items, total] = await Promise.all([
    AuditLog.find()
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AuditLog.estimatedDocumentCount(),
  ]);
  res.json({
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    items: items.map(({ _id, actorName, action, target, detail, ip, createdAt }) => ({
      id: String(_id),
      actorName,
      action,
      target,
      detail,
      ip,
      createdAt,
    })),
  });
});

module.exports = router;
