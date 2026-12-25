// What each audience is allowed to see of a complaint.

const PUBLIC_STATUS = {
  Open: "Received",
  "In Progress": "In progress",
  Escalated: "In progress",
  "Regulatory Review": "In progress",
  "Waiting on Customer": "Waiting for you",
  Resolved: "Resolved",
};

const person = (user) =>
  user && user._id ? { id: String(user._id), name: user.name, role: user.role } : null;

function toListItem(complaint) {
  return {
    id: String(complaint._id),
    reference: complaint.reference,
    subject: complaint.subject,
    excerpt: complaint.text.slice(0, 180),
    customer: complaint.customer,
    channel: complaint.channel,
    category: complaint.category,
    severity: complaint.severity,
    priority: complaint.priority,
    sentiment: complaint.sentiment,
    status: complaint.status,
    regulatoryFlag: complaint.regulatoryFlag,
    escalated: complaint.escalated,
    tags: complaint.tags,
    assignee: person(complaint.assignee),
    slaStartedAt: complaint.slaStartedAt,
    slaWarnAt: complaint.slaWarnAt,
    slaDeadline: complaint.slaDeadline,
    slaPausedAt: complaint.slaPausedAt,
    slaMet: complaint.slaMet,
    resolvedAt: complaint.resolvedAt,
    createdAt: complaint.createdAt,
    updatedAt: complaint.updatedAt,
  };
}

function toDetail(complaint) {
  return {
    ...toListItem(complaint),
    text: complaint.text,
    product: complaint.product,
    rootCause: complaint.rootCause,
    nextBestAction: complaint.nextBestAction,
    analysisSource: complaint.analysisSource,
    similar: complaint.similar.map((item) => ({
      id: String(item.complaint),
      reference: item.reference,
      subject: item.subject,
      score: item.score,
    })),
    firstResponseAt: complaint.firstResponseAt,
    rating: complaint.rating?.score ? complaint.rating : null,
    history: complaint.history.map((item) => ({
      id: String(item._id),
      type: item.type,
      message: item.message,
      authorName: item.authorName,
      timestamp: item.timestamp,
    })),
  };
}

// Internal notes, triage and staff surnames stay out of this one.
function toPublic(complaint) {
  const status = PUBLIC_STATUS[complaint.status];
  return {
    reference: complaint.reference,
    subject: complaint.subject,
    category: complaint.category,
    status,
    customerName: complaint.customer.name,
    createdAt: complaint.createdAt,
    resolvedAt: complaint.resolvedAt,
    targetAt: complaint.slaPausedAt ? null : complaint.slaDeadline,
    rating: complaint.rating?.score ? { score: complaint.rating.score } : null,
    messages: complaint.history
      .filter((item) => item.type === "customer" || item.type === "reply")
      .map((item) => ({
        id: String(item._id),
        from: item.type === "customer" ? "customer" : "support",
        authorName: item.type === "customer" ? item.authorName : item.authorName.split(" ")[0],
        message: item.message,
        timestamp: item.timestamp,
      })),
  };
}

const toUser = (user) => ({
  id: String(user._id),
  name: user.name,
  email: user.email,
  role: user.role,
  active: user.active,
  mustChangePassword: user.mustChangePassword,
  lastLoginAt: user.lastLoginAt,
  createdAt: user.createdAt,
});

module.exports = { toListItem, toDetail, toPublic, toUser };
