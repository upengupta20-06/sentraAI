const { DEFAULT_SETTINGS } = require("../config/constants");

const HOUR = 60 * 60 * 1000;

function allowedHours({ category, priority }, settings) {
  const byCategory = settings.slaHours[category] ?? DEFAULT_SETTINGS.slaHours.General;
  const cap = settings.priorityCaps[priority] ?? Infinity;
  return Math.min(byCategory, cap);
}

// Sets the deadline from the category, the priority and any time spent waiting
// on the customer. Returns true when the deadline moved.
function applyDeadline(complaint, settings) {
  const allowed = allowedHours(complaint, settings) * HOUR;
  const start = new Date(complaint.slaStartedAt).getTime() + (complaint.slaPausedMs || 0);
  const deadline = new Date(start + allowed);
  const moved = complaint.slaDeadline?.getTime() !== deadline.getTime();
  complaint.slaDeadline = deadline;
  complaint.slaWarnAt = new Date(deadline.getTime() - allowed * (settings.warnPercent / 100));
  if (moved) complaint.slaWarned = false;
  return moved;
}

function pause(complaint, now = new Date()) {
  if (!complaint.slaPausedAt) complaint.slaPausedAt = now;
}

function resume(complaint, settings, now = new Date()) {
  if (!complaint.slaPausedAt) return;
  complaint.slaPausedMs = (complaint.slaPausedMs || 0) + (now - complaint.slaPausedAt);
  complaint.slaPausedAt = null;
  applyDeadline(complaint, settings);
}

function restart(complaint, settings, now = new Date()) {
  complaint.slaStartedAt = now;
  complaint.slaPausedAt = null;
  complaint.slaPausedMs = 0;
  complaint.slaMet = null;
  complaint.slaWarned = false;
  complaint.escalated = false;
  complaint.escalatedAt = null;
  applyDeadline(complaint, settings);
}

module.exports = { allowedHours, applyDeadline, pause, resume, restart };
