const express = require("express");
const Complaint = require("../models/complaint");
const Notification = require("../models/notification");
const { STATUSES } = require("../config/constants");
const { notFound } = require("../middleware/errors");
const { requireAdmin, requireAgent } = require("../middleware/auth");
const { limits } = require("../middleware/security");
const { audit } = require("../services/audit");
const { breached, atRisk, OPEN } = require("../services/analytics");
const service = require("../services/complaints");
const { getSettings } = require("../services/settings");
const { toStaff, toCustomer } = require("../services/realtime");
const { toListItem, toDetail } = require("../services/present");
const { draftReply, summarize } = require("../ai/assist");
const schemas = require("./schemas");

const router = express.Router();

const ASSIGNEE = { path: "assignee", select: "name role" };
const SORTS = {
  deadline: { slaDeadline: 1, _id: 1 },
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  updated: { updatedAt: -1, _id: -1 },
};
const BOARD_LIMIT = 50;
const EXPORT_LIMIT = 10000;

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function buildFilter(query, userId) {
  const conditions = [];
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q), "i");
    conditions.push({
      $or: ["reference", "subject", "text", "customer.name", "customer.email", "tags"].map((field) => ({
        [field]: pattern,
      })),
    });
  }
  if (query.status.includes("active")) conditions.push(OPEN);
  else if (query.status.length) conditions.push({ status: { $in: query.status } });
  for (const field of ["category", "priority", "sentiment"]) {
    if (query[field].length) conditions.push({ [field]: { $in: query[field] } });
  }
  if (query.assignee === "me") conditions.push({ assignee: userId });
  else if (query.assignee === "none") conditions.push({ assignee: null });
  else if (query.assignee) conditions.push({ assignee: query.assignee });
  if (query.view === "overdue") conditions.push(breached(new Date()));
  if (query.view === "at-risk") conditions.push(atRisk(new Date()));
  if (query.view === "regulatory") conditions.push({ regulatoryFlag: true });
  if (query.view === "escalated") conditions.push({ escalated: true });
  if (query.tag) conditions.push({ tags: query.tag.toLowerCase() });
  return conditions.length ? { $and: conditions } : {};
}

const sendDetail = async (res, complaint, status = 200) => {
  const populated = await Complaint.findById(complaint._id).populate(ASSIGNEE).lean();
  if (!populated) throw notFound("The complaint");
  res.status(status).json({ complaint: toDetail(populated) });
};

router.param("id", (req, res, next, value) => {
  next(schemas.id.safeParse(value).success ? undefined : notFound("The complaint"));
});

router.get("/", async (req, res) => {
  const query = schemas.listQuery.parse(req.query);
  const filter = buildFilter(query, req.user._id);
  const [items, total] = await Promise.all([
    Complaint.find(filter)
      .sort(SORTS[query.sort])
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .populate(ASSIGNEE)
      .lean(),
    Complaint.countDocuments(filter),
  ]);
  res.json({
    items: items.map(toListItem),
    total,
    page: query.page,
    pages: Math.max(1, Math.ceil(total / query.limit)),
  });
});

router.get("/board", async (req, res) => {
  const query = schemas.filters.parse(req.query);
  const base = buildFilter({ ...query, status: [] }, req.user._id);
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const columns = await Promise.all(
    STATUSES.map(async (status) => {
      const filter = {
        $and: [base, { status }, ...(status === "Resolved" ? [{ resolvedAt: { $gte: weekAgo } }] : [])],
      };
      const [items, total] = await Promise.all([
        Complaint.find(filter)
          .sort(status === "Resolved" ? { resolvedAt: -1 } : { slaDeadline: 1 })
          .limit(BOARD_LIMIT)
          .populate(ASSIGNEE)
          .lean(),
        Complaint.countDocuments(filter),
      ]);
      return { status, total, items: items.map(toListItem) };
    })
  );
  res.json({ columns });
});

// Spreadsheet apps run cells that start with these characters as formulas.
const csvCell = (value) => {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};
const iso = (date) => (date ? date.toISOString() : "");

const CSV_COLUMNS = {
  Reference: (c) => c.reference,
  Subject: (c) => c.subject,
  Complaint: (c) => c.text,
  Customer: (c) => c.customer.name,
  Email: (c) => c.customer.email,
  Status: (c) => c.status,
  Priority: (c) => c.priority,
  Severity: (c) => c.severity,
  Category: (c) => c.category,
  Sentiment: (c) => c.sentiment,
  Assignee: (c) => c.assignee?.name,
  "Regulatory risk": (c) => (c.regulatoryFlag ? "Yes" : "No"),
  Escalated: (c) => (c.escalated ? "Yes" : "No"),
  Tags: (c) => c.tags.join(", "),
  Received: (c) => iso(c.createdAt),
  Deadline: (c) => iso(c.slaDeadline),
  "First response": (c) => iso(c.firstResponseAt),
  Resolved: (c) => iso(c.resolvedAt),
  Rating: (c) => c.rating?.score,
};

router.get("/export.csv", requireAgent, async (req, res) => {
  const query = schemas.listQuery.parse(req.query);
  await audit(req, "complaints.exported");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="complaints-${new Date().toISOString().slice(0, 10)}.csv"`
  );
  // The byte order mark makes Excel read the file as UTF-8.
  res.write(`\uFEFF${Object.keys(CSV_COLUMNS).map(csvCell).join(",")}\r\n`);
  const cursor = Complaint.find(buildFilter(query, req.user._id))
    .sort(SORTS[query.sort])
    .limit(EXPORT_LIMIT)
    .populate(ASSIGNEE)
    .lean()
    .cursor();
  for await (const complaint of cursor) {
    res.write(`${Object.values(CSV_COLUMNS).map((read) => csvCell(read(complaint))).join(",")}\r\n`);
  }
  res.end();
});

router.post("/", requireAgent, async (req, res) => {
  const input = schemas.intake.parse(req.body);
  const complaint = await service.createComplaint({ ...input, channel: "agent" }, req.user);
  await sendDetail(res, complaint, 201);
});

router.post("/bulk", requireAgent, async (req, res) => {
  const { ids, changes } = schemas.bulk.parse(req.body);
  const failed = [];
  for (const id of new Set(ids)) {
    try {
      const { complaint, summary } = await service.updateComplaint(id, changes, req.user);
      if (summary.length) {
        await audit(req, "complaint.updated", { target: complaint.reference, detail: summary.join(". ") });
      }
    } catch (error) {
      if (!error.status) throw error;
      failed.push({ id, message: error.message });
    }
  }
  res.json({ updated: new Set(ids).size - failed.length, failed });
});

router.get("/:id", async (req, res) => sendDetail(res, { _id: req.params.id }));

router.patch("/:id", requireAgent, async (req, res) => {
  const changes = schemas.changes.parse(req.body);
  const { complaint, summary } = await service.updateComplaint(req.params.id, changes, req.user);
  if (summary.length) {
    await audit(req, "complaint.updated", { target: complaint.reference, detail: summary.join(". ") });
  }
  await sendDetail(res, complaint);
});

router.delete("/:id", requireAdmin, async (req, res) => {
  const complaint = await Complaint.findByIdAndDelete(req.params.id);
  if (!complaint) throw notFound("The complaint");
  await Promise.all([
    Notification.deleteMany({ complaint: complaint._id }),
    Complaint.updateMany({ "similar.complaint": complaint._id }, { $pull: { similar: { complaint: complaint._id } } }),
  ]);
  await audit(req, "complaint.deleted", { target: complaint.reference });
  toStaff("complaint:changed", { id: String(complaint._id), kind: "deleted", at: new Date().toISOString() });
  toCustomer(String(complaint._id));
  res.status(204).end();
});

router.post("/:id/replies", requireAgent, async (req, res) => {
  const complaint = await service.addReply(req.params.id, schemas.reply.parse(req.body), req.user);
  await audit(req, "complaint.replied", { target: complaint.reference });
  await sendDetail(res, complaint, 201);
});

router.post("/:id/notes", requireAgent, async (req, res) => {
  const { message } = schemas.note.parse(req.body);
  await sendDetail(res, await service.addNote(req.params.id, message, req.user), 201);
});

router.post("/:id/analyze", requireAgent, limits.assist, async (req, res) => {
  await sendDetail(res, await service.reanalyze(req.params.id, req.user));
});

const loadForAssist = async (id) => {
  const complaint = await Complaint.findById(id).lean();
  if (!complaint) throw notFound("The complaint");
  return complaint;
};

router.post("/:id/draft", requireAgent, limits.assist, async (req, res) => {
  const { tone } = schemas.draft.parse(req.body ?? {});
  const [complaint, { companyName }] = await Promise.all([loadForAssist(req.params.id), getSettings()]);
  res.json(await draftReply(complaint, tone, companyName));
});

router.post("/:id/summary", requireAgent, limits.assist, async (req, res) => {
  res.json(await summarize(await loadForAssist(req.params.id)));
});

module.exports = router;
