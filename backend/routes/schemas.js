const { z } = require("zod");
const { ROLES, STATUSES, LEVELS, SENTIMENTS, CATEGORIES, TONES } = require("../config/constants");

const id = z.string().regex(/^[a-f\d]{24}$/i, "That id is not valid.");
const email = z.string().trim().toLowerCase().max(200).pipe(z.email("Enter a valid email address."));
const password = z
  .string()
  .min(10, "Use at least 10 characters for the password.")
  .max(200, "Use at most 200 characters for the password.");
const name = z.string().trim().min(1, "Enter a name.").max(80, "Use at most 80 characters for the name.");
const message = z
  .string()
  .trim()
  .min(1, "Write a message first.")
  .max(5000, "Use at most 5,000 characters.");

const complaintText = z
  .string()
  .trim()
  .min(10, "Describe the problem in at least 10 characters.")
  .max(5000, "Use at most 5,000 characters.");

const intake = z.object({
  text: complaintText,
  subject: z.string().trim().max(160, "Use at most 160 characters for the subject.").default(""),
  category: z.enum(CATEGORIES).optional(),
  customer: z.object({
    name,
    email,
    phone: z.string().trim().max(40, "Use at most 40 characters for the phone number.").default(""),
  }),
});

const timeZone = z
  .string()
  .max(60)
  .default("UTC")
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "That time zone is not valid.");

const commaList = (values) =>
  z
    .string()
    .max(300)
    .transform((value) => value.split(",").filter(Boolean))
    .pipe(z.array(z.enum(values)));

const filters = z.object({
  q: z.string().trim().max(100).default(""),
  status: commaList([...STATUSES, "active"]).default([]),
  category: commaList(CATEGORIES).default([]),
  priority: commaList(LEVELS).default([]),
  sentiment: commaList(SENTIMENTS).default([]),
  assignee: z.union([id, z.enum(["me", "none"])]).optional(),
  view: z.enum(["overdue", "at-risk", "regulatory", "escalated"]).optional(),
  tag: z.string().trim().max(30).optional(),
});

const listQuery = filters.extend({
  sort: z.enum(["deadline", "newest", "oldest", "updated"]).default("deadline"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const changes = z
  .object({
    status: z.enum(STATUSES),
    category: z.enum(CATEGORIES),
    severity: z.enum(LEVELS),
    priority: z.enum(LEVELS),
    assignee: id.nullable(),
    tags: z
      .array(z.string().trim().toLowerCase().min(1).max(30))
      .max(10, "Use at most 10 tags.")
      .transform((tags) => [...new Set(tags)]),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, "Nothing to change.");

const hours = z.coerce
  .number({ error: "Enter the number of hours." })
  .min(0.5, "Use at least half an hour.")
  .max(720, "Use at most 720 hours.");
const hoursFor = (keys) => z.object(Object.fromEntries(keys.map((key) => [key, hours])));

module.exports = {
  id,
  intake,
  filters,
  listQuery,
  changes,
  login: z.object({ email, password: z.string().min(1, "Enter your password.").max(200) }),
  profile: z.object({ name }),
  passwordChange: z.object({ current: z.string().min(1, "Enter your current password.").max(200), next: password }),
  track: z.object({ reference: z.string().trim().toUpperCase().min(4, "Enter your reference.").max(20), email }),
  customerMessage: z.object({ message }),
  rating: z.object({ score: z.number().int().min(1).max(5), comment: z.string().trim().max(1000).default("") }),
  reply: z.object({ message, status: z.enum(["In Progress", "Waiting on Customer", "Resolved"]).optional() }),
  note: z.object({ message }),
  draft: z.object({ tone: z.enum(TONES).default("friendly") }),
  bulk: z.object({ ids: z.array(id).min(1).max(100), changes }),
  analytics: z.object({ days: z.coerce.number().int().min(1).max(365).default(30), timeZone }),
  newUser: z.object({ name, email, role: z.enum(ROLES) }),
  userChanges: z.object({ name, role: z.enum(ROLES), active: z.boolean() }).partial(),
  savedReply: z.object({
    title: z.string().trim().min(1, "Enter a title.").max(80, "Use at most 80 characters for the title."),
    body: z.string().trim().min(1, "Write the reply.").max(4000, "Use at most 4,000 characters."),
    category: z.enum(CATEGORIES).nullable().default(null),
  }),
  settings: z.object({
    companyName: z.string().trim().min(1, "Enter your company name.").max(60),
    slaHours: hoursFor(CATEGORIES),
    priorityCaps: hoursFor(LEVELS),
    warnPercent: z.coerce.number().int().min(5).max(75),
    autoEscalate: z.boolean(),
  }),
  auditQuery: z.object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  }),
};
