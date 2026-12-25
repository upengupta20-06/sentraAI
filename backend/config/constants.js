const ROLES = ["admin", "agent", "viewer"];

const STATUSES = [
  "Open",
  "In Progress",
  "Waiting on Customer",
  "Escalated",
  "Regulatory Review",
  "Resolved",
];

const LEVELS = ["Low", "Medium", "High", "Critical"];

const SENTIMENTS = ["Negative", "Neutral", "Positive"];

const CATEGORIES = [
  "Payment Issue",
  "Delivery Issue",
  "Account Access",
  "Technical",
  "Product Quality",
  "General",
];

const TONES = ["friendly", "formal", "concise"];

const DEFAULT_SETTINGS = {
  companyName: "SentraAI",
  // Hours allowed to resolve a complaint, by category.
  slaHours: {
    "Payment Issue": 12,
    "Delivery Issue": 24,
    "Account Access": 6,
    Technical: 24,
    "Product Quality": 48,
    General: 48,
  },
  // Upper limit by priority. The shorter of the two applies.
  priorityCaps: { Critical: 4, High: 12, Medium: 48, Low: 96 },
  // Warn the assignee when this share of the time is left.
  warnPercent: 25,
  autoEscalate: true,
};

module.exports = {
  ROLES,
  STATUSES,
  LEVELS,
  SENTIMENTS,
  CATEGORIES,
  TONES,
  DEFAULT_SETTINGS,
};
