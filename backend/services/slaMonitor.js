const Complaint = require("../models/complaint");
const logger = require("../config/logger");
const { isConnected } = require("../database");
const { getSettings } = require("./settings");
const { notify, notifyOwner, adminIds } = require("./notifications");
const { RESOLVED, WAITING, event, announce } = require("./complaints");

const INTERVAL_MS = 30 * 1000;
const RUNNING = { status: { $nin: [RESOLVED, WAITING] } };

// Each complaint is claimed with one atomic update, so running several server
// instances never warns or escalates twice.
async function claimEach(filter, update, handle) {
  for (;;) {
    const complaint = await Complaint.findOneAndUpdate(filter, update, {
      returnDocument: "after",
      updatePipeline: true,
      sort: { slaDeadline: 1 },
    });
    if (!complaint) return;
    await handle(complaint);
  }
}

async function checkDeadlines(now = new Date()) {
  const { autoEscalate } = await getSettings();

  await claimEach(
    { ...RUNNING, slaWarned: false, slaWarnAt: { $lte: now }, slaDeadline: { $gt: now } },
    { $set: { slaWarned: true }, $inc: { __v: 1 } },
    async (complaint) => {
      announce(complaint, "at-risk");
      await notifyOwner(complaint, {
        type: "at-risk",
        title: "Deadline approaching",
        body: `${complaint.reference}: ${complaint.subject}`,
      });
    }
  );

  if (!autoEscalate) return;

  await claimEach(
    { ...RUNNING, escalated: false, slaDeadline: { $lte: now } },
    [
      {
        $set: {
          escalated: true,
          escalatedAt: now,
          slaWarned: true,
          priority: "Critical",
          // Keep regulatory cases in their own queue.
          status: { $cond: [{ $eq: ["$status", "Regulatory Review"] }, "$status", "Escalated"] },
          __v: { $add: ["$__v", 1] },
          updatedAt: now,
        },
      },
    ],
    async (complaint) => {
      await Complaint.updateOne(
        { _id: complaint._id },
        { $push: { history: event("Deadline missed. Escalated automatically") }, $inc: { __v: 1 } }
      );
      announce(complaint, "escalated");
      await notify([complaint.assignee, ...(await adminIds())], {
        type: "escalated",
        title: "Deadline missed",
        body: `${complaint.reference}: ${complaint.subject}`,
        complaint: complaint._id,
      });
    }
  );
}

function startSlaMonitor() {
  let running = false;
  const tick = async () => {
    if (running || !isConnected()) return;
    running = true;
    try {
      await checkDeadlines();
    } catch (error) {
      logger.error({ err: error }, "The deadline check failed");
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, INTERVAL_MS);
  tick();
  return () => clearInterval(timer);
}

module.exports = { checkDeadlines, startSlaMonitor };
