const Complaint = require("../models/complaint");
const User = require("../models/user");
const { CATEGORIES, LEVELS, SENTIMENTS, STATUSES } = require("../config/constants");
const { RESOLVED, WAITING } = require("./complaints");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const OPEN = { status: { $ne: RESOLVED } };
const breached = (now) => ({ status: { $nin: [RESOLVED, WAITING] }, slaDeadline: { $lte: now } });
const atRisk = (now) => ({
  status: { $nin: [RESOLVED, WAITING] },
  slaWarnAt: { $lte: now },
  slaDeadline: { $gt: now },
});

const round = (value, digits = 1) =>
  value === null || value === undefined ? null : Number(value.toFixed(digits));

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const dayKey = (date, timeZone) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

function daysBetween(from, to, timeZone) {
  const days = [];
  // Half-day steps, so a 23-hour day around a clock change is not skipped.
  for (let time = from.getTime(); time <= to.getTime(); time += DAY / 2) {
    const key = dayKey(new Date(time), timeZone);
    if (days[days.length - 1] !== key) days.push(key);
  }
  const last = dayKey(to, timeZone);
  if (days[days.length - 1] !== last) days.push(last);
  return days;
}

const countBy = async (field, match) => {
  const rows = await Complaint.aggregate([
    { $match: match },
    { $group: { _id: `$${field}`, count: { $sum: 1 } } },
  ]);
  return Object.fromEntries(rows.map((row) => [row._id, row.count]));
};

const inOrder = (names, counts) => names.map((name) => ({ name, count: counts[name] || 0 }));

const perDay = async (field, from, to, timeZone) => {
  const rows = await Complaint.aggregate([
    { $match: { [field]: { $gte: from, $lte: to } } },
    {
      $group: {
        _id: { $dateToString: { date: `$${field}`, format: "%Y-%m-%d", timezone: timeZone } },
        count: { $sum: 1 },
      },
    },
  ]);
  return Object.fromEntries(rows.map((row) => [row._id, row.count]));
};

async function periodFigures(from, to) {
  const range = { $gte: from, $lt: to };
  const [received, resolved, responded, ratings] = await Promise.all([
    Complaint.countDocuments({ createdAt: range }),
    Complaint.find({ resolvedAt: range }, { createdAt: 1, resolvedAt: 1, slaMet: 1 }).lean(),
    Complaint.find({ firstResponseAt: range }, { createdAt: 1, firstResponseAt: 1 }).lean(),
    Complaint.aggregate([
      { $match: { "rating.at": range } },
      { $group: { _id: null, average: { $avg: "$rating.score" }, count: { $sum: 1 } } },
    ]),
  ]);
  return {
    received,
    resolved: resolved.length,
    resolutionHours: round(median(resolved.map((c) => (c.resolvedAt - c.createdAt) / HOUR))),
    firstResponseHours: round(median(responded.map((c) => (c.firstResponseAt - c.createdAt) / HOUR))),
    slaMetPercent: resolved.length
      ? round((resolved.filter((c) => c.slaMet).length / resolved.length) * 100, 0)
      : null,
    rating: round(ratings[0]?.average ?? null),
    ratingCount: ratings[0]?.count || 0,
  };
}

async function agentWorkload(from, to) {
  const [agents, open, resolved, ratings] = await Promise.all([
    User.find({ active: true, role: { $in: ["admin", "agent"] } }).sort({ name: 1 }).lean(),
    countBy("assignee", OPEN),
    countBy("assignee", { resolvedAt: { $gte: from, $lte: to } }),
    Complaint.aggregate([
      { $match: { "rating.at": { $gte: from, $lte: to } } },
      { $group: { _id: "$assignee", average: { $avg: "$rating.score" } } },
    ]),
  ]);
  const ratingBy = Object.fromEntries(ratings.map((row) => [row._id, row.average]));
  return agents
    .map((agent) => ({
      id: String(agent._id),
      name: agent.name,
      open: open[agent._id] || 0,
      resolved: resolved[agent._id] || 0,
      rating: round(ratingBy[agent._id] ?? null),
    }))
    .sort((a, b) => b.open - a.open || b.resolved - a.resolved);
}

// A category is spiking when the last 24 hours are far outside its normal daily
// range over the week before: three standard deviations, treating arrivals as random.
const spikeLevel = (usual) => usual + 3 * Math.sqrt(Math.max(usual, 1));

async function findSpikes(now = new Date()) {
  const dayAgo = new Date(now - DAY);
  const weekBefore = new Date(now - 8 * DAY);
  const [recent, earlier] = await Promise.all([
    countBy("category", { createdAt: { $gte: dayAgo } }),
    countBy("category", { createdAt: { $gte: weekBefore, $lt: dayAgo } }),
  ]);
  return Object.entries(recent)
    .map(([category, count]) => ({ category, count, usual: round((earlier[category] || 0) / 7) }))
    .filter(({ count, usual }) => count >= spikeLevel(usual))
    .sort((a, b) => b.count - a.count);
}

async function volumeByHour(from, to, timeZone) {
  const rows = await Complaint.aggregate([
    { $match: { createdAt: { $gte: from, $lte: to } } },
    {
      $group: {
        _id: {
          day: { $isoDayOfWeek: { date: "$createdAt", timezone: timeZone } },
          hour: { $hour: { date: "$createdAt", timezone: timeZone } },
        },
        count: { $sum: 1 },
      },
    },
  ]);
  const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const { _id, count } of rows) grid[_id.day - 1][_id.hour] = count;
  return grid;
}

async function getAnalytics({ days, timeZone }) {
  const now = new Date();
  const from = new Date(now - days * DAY);
  const previousFrom = new Date(now - 2 * days * DAY);
  const received = { createdAt: { $gte: from, $lte: now } };

  const [current, previous, created, closed, categories, severities, sentiments, statuses, agents, hours, spikes] =
    await Promise.all([
      periodFigures(from, now),
      periodFigures(previousFrom, from),
      perDay("createdAt", from, now, timeZone),
      perDay("resolvedAt", from, now, timeZone),
      countBy("category", received),
      countBy("severity", received),
      countBy("sentiment", received),
      countBy("status", OPEN),
      agentWorkload(from, now),
      volumeByHour(from, now, timeZone),
      findSpikes(now),
    ]);

  return {
    days,
    current,
    previous,
    daily: daysBetween(from, now, timeZone).map((day) => ({
      day,
      received: created[day] || 0,
      resolved: closed[day] || 0,
    })),
    categories: inOrder(CATEGORIES, categories),
    severities: inOrder(LEVELS, severities),
    sentiments: inOrder(SENTIMENTS, sentiments),
    openByStatus: inOrder(STATUSES.filter((status) => status !== RESOLVED), statuses),
    agents,
    hours,
    spikes,
  };
}

async function getOverview(userId) {
  const now = new Date();
  const dayAgo = new Date(now - DAY);
  const populate = { path: "assignee", select: "name role" };
  const [open, breachedCount, atRiskCount, unassigned, mine, receivedToday, resolvedToday, attention, recent, spikes] =
    await Promise.all([
      Complaint.countDocuments(OPEN),
      Complaint.countDocuments(breached(now)),
      Complaint.countDocuments(atRisk(now)),
      Complaint.countDocuments({ ...OPEN, assignee: null }),
      Complaint.countDocuments({ ...OPEN, assignee: userId }),
      Complaint.countDocuments({ createdAt: { $gte: dayAgo } }),
      Complaint.countDocuments({ resolvedAt: { $gte: dayAgo } }),
      Complaint.find({ status: { $nin: [RESOLVED, WAITING] } })
        .sort({ slaDeadline: 1 })
        .limit(8)
        .populate(populate)
        .lean(),
      Complaint.aggregate([
        { $sort: { updatedAt: -1 } },
        { $limit: 15 },
        { $project: { reference: 1, subject: 1, last: { $arrayElemAt: ["$history", -1] } } },
        { $sort: { "last.timestamp": -1 } },
        { $limit: 10 },
      ]),
      findSpikes(now),
    ]);
  return {
    counts: {
      open,
      breached: breachedCount,
      atRisk: atRiskCount,
      unassigned,
      mine,
      receivedToday,
      resolvedToday,
    },
    attention,
    recent: recent
      .filter((item) => item.last)
      .map((item) => ({
        id: String(item._id),
        reference: item.reference,
        subject: item.subject,
        type: item.last.type,
        message: item.last.message.slice(0, 160),
        authorName: item.last.authorName,
        timestamp: item.last.timestamp,
      })),
    spikes,
  };
}

module.exports = { getAnalytics, getOverview, breached, atRisk, OPEN };
