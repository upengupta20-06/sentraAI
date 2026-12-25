// Mirrors backend/config/constants.js.
export const STATUSES = ["Open", "In Progress", "Waiting on Customer", "Escalated", "Regulatory Review", "Resolved"];
export const LEVELS = ["Low", "Medium", "High", "Critical"];
export const CATEGORIES = [
  "Payment Issue",
  "Delivery Issue",
  "Account Access",
  "Technical",
  "Product Quality",
  "General",
];
export const TONES = [
  { value: "friendly", label: "Friendly" },
  { value: "formal", label: "Formal" },
  { value: "concise", label: "Concise" },
];
export const ROLES = [
  { value: "agent", label: "Agent", hint: "Works on complaints" },
  { value: "admin", label: "Admin", hint: "Also manages the team, rules and audit log" },
  { value: "viewer", label: "Viewer", hint: "Can read everything, but change nothing" },
];
