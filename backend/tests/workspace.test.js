const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { io: connect } = require("socket.io-client");
const h = require("./helpers");
const Complaint = require("../models/complaint");
const User = require("../models/user");
const { DEFAULT_SETTINGS } = require("../config/constants");
const { isAllowedOrigin } = require("../middleware/security");
const { backgroundIdle } = require("../services/complaints");
const { prepareDatabase, ensureFirstAdmin } = require("../services/bootstrap");
const { startRealtime, stopRealtime } = require("../services/realtime");
const { signSession } = require("../services/tokens");
const config = require("../config");

let app;
let admin;
let adminUser;
test.before(async () => {
  await h.startDatabase("workspace");
  app = h.createApp();
  adminUser = await h.createUser("admin");
  admin = await h.signIn(app, adminUser);
});
test.after(h.stopDatabase);

test("complaints from version 1 are upgraded and can be used", async () => {
  // A version 1 database doesn't have the unique index on references yet.
  await Complaint.collection.dropIndex("reference_1");
  await Complaint.collection.insertMany([
    {
      text: "Payment failed but money deducted",
      sentiment: "NEGATIVE",
      category: "Auth Issue",
      severity: "High",
      priority: "High",
      status: "In Progress",
      aiResponse: "We are on it",
      slaDeadline: new Date(),
      history: [{ message: "Payment failed but money deducted", sender: "User", timestamp: new Date() }],
      createdAt: new Date("2026-01-05T10:00:00Z"),
      updatedAt: new Date("2026-01-06T10:00:00Z"),
      __v: 0,
    },
    { text: "Second old one", status: "Resolved", createdAt: new Date("2026-01-05T10:00:00Z") },
  ]);
  await prepareDatabase();
  const [old] = await Complaint.find({ text: /Payment failed but/ });
  assert.match(old.reference, /^SNT-/);
  assert.equal(old.sentiment, "Negative");
  assert.equal(old.category, "Account Access");
  assert.equal(old.createdAt.toISOString(), "2026-01-05T10:00:00.000Z");
  assert.equal(old.history[0].type, "customer");
  assert.equal(await Complaint.collection.countDocuments({ aiResponse: { $exists: true } }), 0);
  await admin.post(`/api/complaints/${old._id}/notes`).send({ message: "Still editable" }).expect(201);
  // A complaint without an email can't be looked up by guessing an empty one.
  await h.request(app).post("/api/public/track").send({ reference: old.reference, email: "" }).expect(400);
  await Complaint.deleteMany({});
});

test("analytics add up", async () => {
  const HOUR = 60 * 60 * 1000;
  const at = (hoursAgo) => new Date(Date.now() - hoursAgo * HOUR);
  const make = (reference, extra) => ({
    reference,
    subject: "s",
    text: "t",
    slaDeadline: at(-5),
    slaWarnAt: at(-4),
    ...extra,
  });
  await Complaint.insertMany(
    [
      make("A", { createdAt: at(30), firstResponseAt: at(29), resolvedAt: at(20), status: "Resolved", slaMet: true, category: "Technical", assignee: adminUser._id, rating: { score: 4, at: at(19) } }),
      make("B", { createdAt: at(30), resolvedAt: at(10), status: "Resolved", slaMet: false, category: "Technical" }),
      make("C", { createdAt: at(3), category: "Payment Issue", slaDeadline: at(1) }),
      make("D", { createdAt: at(2), category: "Payment Issue", slaWarnAt: at(1), assignee: adminUser._id }),
      make("E", { createdAt: at(1), category: "Payment Issue", status: "Waiting on Customer", slaDeadline: at(0.5) }),
    ],
    { timestamps: false }
  );
  const { body } = await admin.get("/api/analytics").query({ days: 7, timeZone: "Asia/Kolkata" }).expect(200);
  assert.equal(body.current.received, 5);
  assert.equal(body.current.resolved, 2);
  assert.equal(body.current.resolutionHours, 15);
  assert.equal(body.current.firstResponseHours, 1);
  assert.equal(body.current.slaMetPercent, 50);
  assert.equal(body.current.rating, 4);
  const sum = (items, key = "count") => items.reduce((total, item) => total + item[key], 0);
  assert.equal(sum(body.daily, "received"), 5);
  assert.equal(sum(body.daily, "resolved"), 2);
  assert.equal(sum(body.categories), 5);
  assert.equal(sum(body.openByStatus), 3);
  assert.equal(body.hours.flat().reduce((a, b) => a + b), 5);
  assert.deepEqual(body.spikes.map((spike) => spike.category), ["Payment Issue"]);
  await admin.get("/api/analytics").query({ timeZone: "Mars/Base" }).expect(400);

  const overview = (await admin.get("/api/overview").expect(200)).body;
  assert.deepEqual(
    [overview.counts.open, overview.counts.breached, overview.counts.atRisk, overview.counts.mine],
    [3, 1, 1, 1]
  );
  assert.equal(overview.attention[0].reference, "C");
});

test("saving SLA rules moves open deadlines", async () => {
  const before = await Complaint.findOne({ reference: "D" });
  const settings = { ...DEFAULT_SETTINGS, companyName: "Acme", slaHours: { ...DEFAULT_SETTINGS.slaHours, "Payment Issue": 2 } };
  await admin.put("/api/settings").send(settings).expect(200);
  await backgroundIdle();
  const after = await Complaint.findOne({ reference: "D" });
  assert.equal(after.slaDeadline - before.slaStartedAt, 2 * 60 * 60 * 1000);
  assert.equal((await h.request(app).get("/api/public/config").expect(200)).body.companyName, "Acme");
  await admin.put("/api/settings").send({ ...settings, warnPercent: 500 }).expect(400);
});

test("saved replies and the audit log", async () => {
  const created = await admin.post("/api/saved-replies").send({ title: "Hello", body: "Hi {{name}}" }).expect(201);
  await admin.put(`/api/saved-replies/${created.body.item.id}`).send({ title: "Hello again", body: "Hi" }).expect(200);
  await admin.delete(`/api/saved-replies/${created.body.item.id}`).expect(204);
  const log = await admin.get("/api/audit").expect(200);
  assert.ok(log.body.items.some((item) => item.action === "saved-reply.deleted" && item.target === "Hello again"));
});

test("the first admin comes from the environment, only on an empty team", async () => {
  Object.assign(config, { adminEmail: "first@example.com", adminPassword: "long-enough-password" });
  await ensureFirstAdmin();
  assert.equal(await User.countDocuments({ email: "first@example.com" }), 0);

  const team = await User.find().select("+passwordHash").lean();
  await User.deleteMany({});
  await ensureFirstAdmin();
  const [first] = await User.find();
  assert.deepEqual([first.email, first.role, first.mustChangePassword], ["first@example.com", "admin", true]);
  await User.deleteMany({});
  await User.collection.insertMany(team);
});

test("live updates reach signed-in staff only", async () => {
  const server = http.createServer(app);
  startRealtime(server, isAllowedOrigin);
  await new Promise((resolve) => server.listen(0, resolve));
  const url = `http://localhost:${server.address().port}`;
  const open = (options) => connect(url, { transports: ["websocket"], reconnection: false, ...options });
  const outcome = (socket) =>
    new Promise((resolve) => {
      socket.once("connect", () => resolve("connected"));
      socket.once("connect_error", () => resolve("refused"));
    });

  const stranger = open();
  const foreign = open({ extraHeaders: { Origin: "https://evil.example", Cookie: `sentra_session=${signSession(adminUser)}` } });
  const staff = open({ extraHeaders: { Cookie: `sentra_session=${signSession(adminUser)}` } });
  assert.deepEqual(await Promise.all([stranger, foreign, staff].map(outcome)), ["refused", "refused", "connected"]);

  const received = new Promise((resolve) => staff.once("complaint:changed", resolve));
  const { body } = await h.request(app).post("/api/public/complaints").send(h.complaintInput()).expect(201);
  assert.equal((await received).reference, body.complaint.reference);

  const customer = connect(`${url}/track`, { transports: ["websocket"], reconnection: false, auth: { token: body.token } });
  assert.equal(await outcome(customer), "connected");
  const updated = new Promise((resolve) => customer.once("updated", () => resolve(true)));
  const saved = await Complaint.findOne({ reference: body.complaint.reference });
  await admin.post(`/api/complaints/${saved._id}/replies`).send({ message: "On it" }).expect(201);
  assert.equal(await updated, true);

  for (const socket of [stranger, foreign, staff, customer]) socket.close();
  await stopRealtime();
});
