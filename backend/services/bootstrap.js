const mongoose = require("mongoose");
const Complaint = require("../models/complaint");
const User = require("../models/user");
require("../models/savedReply");
require("../models/setting");
require("../models/notification");
require("../models/auditLog");
const config = require("../config");
const logger = require("../config/logger");
const { CATEGORIES, LEVELS, STATUSES } = require("../config/constants");
const { newReference } = require("./complaints");
const { getSettings } = require("./settings");
const sla = require("./sla");
const { hashPassword } = require("./tokens");

// Creates the first admin from ADMIN_EMAIL and ADMIN_PASSWORD. It never touches
// an existing team.
async function ensureFirstAdmin() {
  if (await User.exists({})) return;
  if (!config.adminEmail || !config.adminPassword) {
    logger.warn(
      "There are no staff accounts yet. Run `npm run create-admin`, or set ADMIN_EMAIL and ADMIN_PASSWORD and restart."
    );
    return;
  }
  if (config.adminPassword.length < 10) {
    logger.error("ADMIN_PASSWORD needs at least 10 characters. No admin account was created.");
    return;
  }
  try {
    await User.create({
      name: "Administrator",
      email: config.adminEmail,
      role: "admin",
      passwordHash: await hashPassword(config.adminPassword),
      mustChangePassword: true,
    });
    logger.info({ email: config.adminEmail }, "Created the first admin account");
  } catch (error) {
    // Another instance starting at the same moment may have created it.
    if (error.code !== 11000) throw error;
  }
}

const OLD_SENDERS = { User: "customer", Agent: "event", System: "event", Legal: "note" };
const OLD_CATEGORIES = { "Auth Issue": "Account Access" };

const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

// Brings complaints saved by version 1 up to the current structure.
async function upgradeOldComplaints() {
  const { collection } = Complaint;
  const filter = { reference: { $exists: false } };
  if (!(await collection.findOne(filter, { projection: { _id: 1 } }))) return;

  const settings = await getSettings();
  let upgraded = 0;
  for await (const old of collection.find(filter)) {
    const text = String(old.text || "").slice(0, 5000) || "(no text)";
    const sentiment = String(old.sentiment || "").toLowerCase();
    const createdAt = old.createdAt || old._id.getTimestamp();
    const status = pick(old.status, STATUSES, "Open");
    const updatedAt = old.updatedAt || createdAt;
    const complaint = {
      reference: newReference(),
      subject: text.length > 90 ? `${text.slice(0, 87)}...` : text,
      text,
      channel: "portal",
      customer: { name: "", email: "", phone: "" },
      category: pick(OLD_CATEGORIES[old.category] || old.category, CATEGORIES, "General"),
      severity: pick(old.severity, LEVELS, "Medium"),
      priority: pick(old.priority, LEVELS, "Medium"),
      sentiment: { positive: "Positive", negative: "Negative" }[sentiment] || "Neutral",
      product: old.product && old.product !== "Unknown" ? String(old.product) : "",
      rootCause: String(old.rootCause || ""),
      nextBestAction: String(old.nextBestAction || ""),
      regulatoryFlag: Boolean(old.regulatoryFlag),
      similar: [],
      status,
      createdAt,
      updatedAt,
      resolvedAt: status === "Resolved" ? updatedAt : null,
      slaMet: status === "Resolved" && old.slaDeadline ? updatedAt <= old.slaDeadline : null,
      slaStartedAt: createdAt,
      escalated: Boolean(old.escalated),
      history: (old.history || []).map((item) => ({
        type: OLD_SENDERS[item.sender] || "event",
        message: String(item.message || ""),
        public: item.sender === "User",
        authorName: item.sender === "User" ? "" : String(item.sender || "System"),
        timestamp: item.timestamp || createdAt,
      })),
    };
    sla.applyDeadline(complaint, settings);
    const fields = new Complaint({ ...complaint, _id: old._id }).toObject();
    delete fields._id;
    await collection.updateOne(
      { _id: old._id, ...filter },
      { $set: { ...fields, createdAt, updatedAt }, $unset: { aiResponse: "" } }
    );
    upgraded += 1;
  }
  logger.info({ upgraded }, "Upgraded complaints from an earlier version");
}

async function prepareDatabase() {
  // Old complaints have no reference, so they come before its unique index.
  await upgradeOldComplaints();
  await Promise.all(Object.values(mongoose.models).map((model) => model.createIndexes()));
}

module.exports = { prepareDatabase, ensureFirstAdmin };
