const crypto = require("crypto");
const mongoose = require("mongoose");
const Complaint = require("../models/complaint");
const User = require("../models/user");
const logger = require("../config/logger");
const { LEVELS } = require("../config/constants");
const { HttpError, notFound } = require("../middleware/errors");
const ai = require("../ai/client");
const { analyzeWithRules } = require("../ai/rules");
const { analyzeWithAi } = require("../ai/analyze");
const { findSimilar } = require("../ai/similarity");
const { getSettings } = require("./settings");
const sla = require("./sla");
const { notify, notifyOwner, adminIds } = require("./notifications");
const { toStaff, toCustomer } = require("./realtime");

const WAITING = "Waiting on Customer";
const RESOLVED = "Resolved";
const MAX_ATTEMPTS = 4;

// No 0/O or 1/I, so references survive being read aloud or copied by hand.
const REFERENCE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const newReference = () =>
  `SNT-${Array.from(crypto.randomBytes(8), (byte) => REFERENCE_ALPHABET[byte % 32]).join("")}`;

const event = (message, actor, { isPublic = false } = {}) => ({
  type: "event",
  message,
  public: isPublic,
  author: actor?._id || null,
  authorName: actor?.name || "System",
});

function announce(complaint, kind, actor = null, { customer = true } = {}) {
  toStaff("complaint:changed", {
    id: String(complaint._id),
    reference: complaint.reference,
    subject: complaint.subject,
    status: complaint.status,
    priority: complaint.priority,
    kind,
    by: actor?.name || "",
    at: new Date().toISOString(),
  });
  if (customer) toCustomer(String(complaint._id));
}

// Regulatory complaints are handled as High or above.
const priorityFor = ({ severity, regulatoryFlag }) =>
  regulatoryFlag && LEVELS.indexOf(severity) < LEVELS.indexOf("High") ? "High" : severity;

function applyAnalysis(complaint, analysis, source, settings) {
  const { regulatoryFlag, ...fields } = analysis;
  Object.assign(complaint, fields, {
    regulatoryFlag,
    priority: priorityFor(analysis),
    analysisSource: source,
  });
  if (regulatoryFlag && complaint.status === "Open") complaint.status = "Regulatory Review";
  if (!regulatoryFlag && complaint.status === "Regulatory Review" && !complaint.triageEdited) {
    complaint.status = "Open";
  }
  sla.applyDeadline(complaint, settings);
}

// Loads, changes and saves a complaint, and starts over if someone else saved first.
async function modify(id, change) {
  for (let attempt = 1; ; attempt += 1) {
    const complaint = mongoose.isValidObjectId(id) ? await Complaint.findById(id) : null;
    if (!complaint) throw notFound("The complaint");
    const result = await change(complaint);
    if (result === false) return complaint;
    try {
      return await complaint.save();
    } catch (error) {
      if (!(error instanceof mongoose.Error.VersionError) || attempt >= MAX_ATTEMPTS) throw error;
    }
  }
}

// Background work, tracked so that shutdown and tests can wait for it.
const background = new Set();
function runInBackground(task) {
  const promise = task().catch((error) => logger.warn({ err: error.message }, "Background task failed"));
  background.add(promise);
  promise.finally(() => background.delete(promise));
}
const backgroundIdle = () => Promise.all([...background]);

async function alertIfSerious(complaint) {
  if (complaint.priority !== "Critical" && !complaint.regulatoryFlag) return;
  await notify([...(await adminIds()), complaint.assignee], {
    type: "critical",
    title: complaint.regulatoryFlag ? "Regulatory risk reported" : "Critical complaint received",
    body: `${complaint.reference}: ${complaint.subject}`,
    complaint: complaint._id,
  });
}

async function refineWithAi(id, chosenCategory) {
  const original = await Complaint.findById(id).lean();
  if (!original) return;
  const analysis = await analyzeWithAi(original);
  if (chosenCategory) analysis.category = chosenCategory;
  const settings = await getSettings();
  let applied = false;
  const complaint = await modify(id, (current) => {
    applied = !current.triageEdited && current.status !== RESOLVED;
    if (!applied) return false;
    applyAnalysis(current, analysis, "ai", settings);
    return true;
  });
  if (!applied) return;
  announce(complaint, "analyzed");
  const wasSerious = original.priority === "Critical" || original.regulatoryFlag;
  if (!wasSerious) await alertIfSerious(complaint);
}

const subjectFrom = (text) => {
  const line = text.trim().split(/\n|(?<=[.!?])\s/)[0].trim().replace(/[.,;:]+$/, "");
  return line.length <= 90 ? line : `${line.slice(0, 87).replace(/\s+\S*$/, "")}...`;
};

async function createComplaint({ text, subject, customer, channel, category }, actor = null) {
  const settings = await getSettings();
  const complaint = new Complaint({
    reference: newReference(),
    subject: subject || subjectFrom(text),
    text,
    channel,
    customer,
    slaStartedAt: new Date(),
    history: [
      { type: "customer", message: text, public: true, authorName: customer.name },
      ...(actor ? [event("Logged on behalf of the customer", actor)] : []),
    ],
  });

  // The person who wrote it knows the topic better than keyword matching does.
  const analysis = analyzeWithRules(`${complaint.subject}. ${text}`, category);
  applyAnalysis(complaint, analysis, "rules", settings);
  complaint.similar = await findSimilar(complaint);

  for (let attempt = 1; ; attempt += 1) {
    try {
      await complaint.save();
      break;
    } catch (error) {
      if (error.code !== 11000 || attempt >= MAX_ATTEMPTS) throw error;
      complaint.reference = newReference();
    }
  }

  announce(complaint, "created", actor);
  await alertIfSerious(complaint);
  if (ai.isEnabled()) runInBackground(() => refineWithAi(complaint._id, category));
  return complaint;
}

function changeStatus(complaint, status, settings, actor, now) {
  const previous = complaint.status;
  if (previous === status) return;
  complaint.status = status;

  if (previous === RESOLVED) {
    complaint.resolvedAt = null;
    sla.restart(complaint, settings, now);
  }
  if (previous === WAITING) sla.resume(complaint, settings, now);
  if (status === WAITING) sla.pause(complaint, now);
  if (status === "Escalated" && !complaint.escalated) {
    complaint.escalated = true;
    complaint.escalatedAt = now;
  }
  if (status === RESOLVED) {
    complaint.resolvedAt = now;
    complaint.slaMet = now <= complaint.slaDeadline;
  }
  const message = previous === RESOLVED ? "Complaint reopened" : `Status changed to ${status}`;
  complaint.history.push(event(message, actor, { isPublic: true }));
}

async function resolveAssignee(id) {
  if (id === undefined) return undefined;
  if (id === null) return null;
  const user = await User.findOne({ _id: id, active: true, role: { $in: ["admin", "agent"] } }).lean();
  if (!user) throw new HttpError(400, "Pick an active agent.", "INVALID_ASSIGNEE");
  return user;
}

const TRIAGE_FIELDS = { category: "Category", severity: "Severity", priority: "Priority" };

async function updateComplaint(id, changes, actor) {
  const settings = await getSettings();
  const assignee = await resolveAssignee(changes.assignee);
  let newlyAssigned = false;
  let summary = [];

  const complaint = await modify(id, (current) => {
    const now = new Date();
    const eventsBefore = current.history.length;
    newlyAssigned = false;

    let retimed = false;
    for (const [field, label] of Object.entries(TRIAGE_FIELDS)) {
      if (changes[field] === undefined || changes[field] === current[field]) continue;
      current.history.push(event(`${label} changed from ${current[field]} to ${changes[field]}`, actor));
      current[field] = changes[field];
      current.triageEdited = true;
      retimed = true;
    }
    if (retimed && current.status !== RESOLVED) sla.applyDeadline(current, settings);

    if (changes.tags !== undefined) current.tags = changes.tags;

    if (assignee !== undefined && String(assignee?._id || "") !== String(current.assignee || "")) {
      current.assignee = assignee?._id || null;
      current.history.push(event(assignee ? `Assigned to ${assignee.name}` : "Unassigned", actor));
      newlyAssigned = Boolean(assignee);
    }
    if (changes.status !== undefined) changeStatus(current, changes.status, settings, actor, now);

    summary = current.history.slice(eventsBefore).map((item) => item.message);
    return current.isModified();
  });

  if (summary.length || changes.tags !== undefined) announce(complaint, "updated", actor);
  if (newlyAssigned && String(assignee._id) !== String(actor._id)) {
    await notify([assignee._id], {
      type: "assigned",
      title: `${actor.name} assigned you a complaint`,
      body: `${complaint.reference}: ${complaint.subject}`,
      complaint: complaint._id,
    });
  }
  return { complaint, summary };
}

async function addReply(id, { message, status }, actor) {
  const settings = await getSettings();
  const complaint = await modify(id, (current) => {
    const now = new Date();
    current.history.push({ type: "reply", message, public: true, author: actor._id, authorName: actor.name });
    current.firstResponseAt ??= now;
    current.assignee ??= actor._id;
    const next = status || (current.status === "Open" ? "In Progress" : null);
    if (next) changeStatus(current, next, settings, actor, now);
  });
  announce(complaint, "replied", actor);
  return complaint;
}

async function addNote(id, message, actor) {
  const complaint = await modify(id, (current) => {
    current.history.push({ type: "note", message, author: actor._id, authorName: actor.name });
  });
  announce(complaint, "noted", actor, { customer: false });
  return complaint;
}

async function addCustomerMessage(id, message) {
  const settings = await getSettings();
  const complaint = await modify(id, (current) => {
    const now = new Date();
    current.history.push({
      type: "customer",
      message,
      public: true,
      authorName: current.customer.name,
    });
    if (current.status === RESOLVED || current.status === WAITING) {
      const next = current.firstResponseAt ? "In Progress" : "Open";
      changeStatus(current, next, settings, { name: current.customer.name || "Customer" }, now);
    }
  });
  announce(complaint, "customer-replied", { name: complaint.customer.name });
  await notifyOwner(complaint, {
    type: "customer-reply",
    title: `${complaint.customer.name || "The customer"} replied`,
    body: `${complaint.reference}: ${message.slice(0, 120)}`,
  });
  return complaint;
}

async function rateComplaint(id, { score, comment }) {
  const complaint = await modify(id, (current) => {
    if (current.status !== RESOLVED) {
      throw new HttpError(409, "You can rate a complaint once it is resolved.", "NOT_RESOLVED");
    }
    current.rating = { score, comment, at: new Date() };
    current.history.push(event(`Customer rated the outcome ${score} out of 5`, { name: current.customer.name }));
  });
  announce(complaint, "rated", { name: complaint.customer.name });
  return complaint;
}

async function reanalyze(id, actor) {
  const original = await Complaint.findById(id).lean();
  if (!original) throw notFound("The complaint");
  let analysis = analyzeWithRules(`${original.subject}. ${original.text}`);
  let source = "rules";
  if (ai.isEnabled()) {
    try {
      analysis = await analyzeWithAi(original);
      source = "ai";
    } catch (error) {
      logger.warn({ err: error.message }, "AI analysis failed, using the rules-based version");
    }
  }
  const [settings, similar] = await Promise.all([
    getSettings(),
    findSimilar({ ...original, excludeId: original._id }),
  ]);
  const complaint = await modify(id, (current) => {
    if (current.status === RESOLVED) {
      throw new HttpError(409, "Reopen the complaint before analysing it again.", "RESOLVED");
    }
    current.triageEdited = false;
    applyAnalysis(current, analysis, source, settings);
    current.similar = similar;
    current.history.push(event("Analysis run again", actor));
  });
  announce(complaint, "analyzed", actor);
  return complaint;
}

// Moves every open deadline after an admin changes the SLA rules.
async function reapplySla(settings) {
  const cursor = Complaint.find({ status: { $ne: RESOLVED } }, { _id: 1 }).lean().cursor();
  for await (const { _id } of cursor) {
    try {
      await modify(_id, (current) => {
        if (current.status === RESOLVED) return false;
        sla.applyDeadline(current, settings);
        return current.isModified();
      });
    } catch (error) {
      // One bad record must not keep the rest on the old rules.
      logger.warn({ err: error.message, complaint: String(_id) }, "Could not move a deadline");
    }
  }
  toStaff("complaint:changed", { kind: "rules", at: new Date().toISOString() });
}

module.exports = {
  WAITING,
  RESOLVED,
  newReference,
  createComplaint,
  updateComplaint,
  addReply,
  addNote,
  addCustomerMessage,
  rateComplaint,
  reanalyze,
  reapplySla,
  modify,
  event,
  announce,
  runInBackground,
  backgroundIdle,
};
