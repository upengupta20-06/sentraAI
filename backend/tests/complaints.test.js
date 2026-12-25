const test = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const Complaint = require("../models/complaint");
const Notification = require("../models/notification");
const { checkDeadlines } = require("../services/slaMonitor");
const { modify } = require("../services/complaints");

const HOUR = 60 * 60 * 1000;

let app;
let admin;
let agent;
let agentUser;
test.before(async () => {
  await h.startDatabase("complaints");
  app = h.createApp();
  agentUser = await h.createUser("agent", { name: "Arjun Mehta" });
  admin = await h.signIn(app, await h.createUser("admin"));
  agent = await h.signIn(app, agentUser);
});
test.after(h.stopDatabase);

const submit = async (overrides) => {
  const res = await h.request(app).post("/api/public/complaints").send(h.complaintInput(overrides)).expect(201);
  const saved = await Complaint.findOne({ reference: res.body.complaint.reference });
  return { ...res.body, id: String(saved._id), saved };
};

test("a submitted complaint is saved, triaged and gets a deadline", async () => {
  const { complaint, saved } = await submit();
  assert.match(complaint.reference, /^SNT-[2-9A-HJ-NP-Z]{8}$/);
  assert.equal(saved.category, "Payment Issue");
  assert.equal(saved.priority, "High");
  assert.ok(saved.slaDeadline > new Date());
  assert.equal(saved.history.length, 1);
});

test("bad submissions are rejected with a message for each field", async () => {
  const res = await h
    .request(app)
    .post("/api/public/complaints")
    .send({ text: "short", customer: { name: "", email: "nope" } })
    .expect(400);
  assert.deepEqual(Object.keys(res.body.error.fields).sort(), ["customer.email", "customer.name", "text"]);
  await h.request(app).post("/api/public/complaints").send({ ...h.complaintInput(), website: "spam" }).expect(400);
  await h.request(app).post("/api/public/complaints").set("Content-Type", "application/json").send("{bad").expect(400);
});

test("customers need both the reference and the matching email", async () => {
  const { complaint } = await submit();
  const lookup = (email) => h.request(app).post("/api/public/track").send({ reference: complaint.reference, email });
  await lookup("someone.else@example.com").expect(404);
  const res = await lookup("PRIYA@example.com").expect(200);
  assert.equal(res.body.complaint.subject, "Charged twice");
  await h.request(app).get("/api/public/track").set("Authorization", "Bearer nonsense").expect(401);
});

test("customers never see notes, triage or surnames", async () => {
  const { id, token } = await submit();
  await agent.post(`/api/complaints/${id}/notes`).send({ message: "Looks like a fraudster" }).expect(201);
  await agent.post(`/api/complaints/${id}/replies`).send({ message: "We are checking this." }).expect(201);
  const res = await h.request(app).get("/api/public/track").set("Authorization", `Bearer ${token}`).expect(200);
  const seen = JSON.stringify(res.body);
  for (const secret of ["fraudster", "Mehta", "regulatoryFlag", "priority", "rootCause", "assignee"]) {
    assert.equal(seen.includes(secret), false, `${secret} leaked`);
  }
  assert.match(seen, /We are checking this/);
});

test("a full conversation: reply, wait, customer answer, resolve, rate, reopen", async () => {
  const { id, token } = await submit();
  const customer = (path, body) =>
    h.request(app).post(`/api/public/track/${path}`).set("Authorization", `Bearer ${token}`).send(body);

  const replied = await agent
    .post(`/api/complaints/${id}/replies`)
    .send({ message: "Could you send your order number?", status: "Waiting on Customer" })
    .expect(201);
  assert.equal(replied.body.complaint.status, "Waiting on Customer");
  assert.equal(replied.body.complaint.assignee.name, "Arjun Mehta");
  assert.ok(replied.body.complaint.slaPausedAt);

  await customer("rating", { score: 5 }).expect(409);
  await customer("messages", { message: "It is 48213." }).expect(201);
  assert.equal((await Complaint.findById(id)).status, "In Progress");
  assert.equal(await Notification.countDocuments({ user: agentUser._id, type: "customer-reply" }), 1);

  const resolved = await agent.patch(`/api/complaints/${id}`).send({ status: "Resolved" }).expect(200);
  assert.equal(resolved.body.complaint.slaMet, true);
  await customer("rating", { score: 9 }).expect(400);
  await customer("rating", { score: 4, comment: "Good" }).expect(200);

  await customer("messages", { message: "It happened again." }).expect(201);
  const reopened = await Complaint.findById(id);
  assert.equal(reopened.status, "In Progress");
  assert.equal(reopened.resolvedAt, null);
  assert.ok(reopened.slaDeadline > new Date());
});

test("changing triage moves the deadline and is recorded", async () => {
  const { id, saved } = await submit({ category: "Delivery Issue", text: "The parcel is a little late this week." });
  const res = await agent.patch(`/api/complaints/${id}`).send({ priority: "Critical", tags: ["VIP", "vip"] }).expect(200);
  assert.deepEqual(res.body.complaint.tags, ["vip"]);
  assert.equal(new Date(res.body.complaint.slaDeadline) - saved.slaStartedAt, 4 * HOUR);
  assert.ok(res.body.complaint.history.some((item) => item.message.startsWith("Priority changed")));
  await agent.patch(`/api/complaints/${id}`).send({ status: "Nonsense" }).expect(400);
  await agent.patch(`/api/complaints/${id}`).send({}).expect(400);
});

test("assigning notifies the new owner and refuses viewers", async () => {
  const { id } = await submit();
  const viewer = await h.createUser("viewer");
  await admin.patch(`/api/complaints/${id}`).send({ assignee: String(viewer._id) }).expect(400);
  await admin.patch(`/api/complaints/${id}`).send({ assignee: String(agentUser._id) }).expect(200);
  assert.equal(await Notification.countDocuments({ complaint: id, user: agentUser._id, type: "assigned" }), 1);
});

test("missed deadlines escalate exactly once", async () => {
  const { id } = await submit();
  await Complaint.updateOne({ _id: id }, { slaDeadline: new Date(Date.now() - HOUR), slaWarnAt: new Date(0) });
  await Promise.all([checkDeadlines(), checkDeadlines(), checkDeadlines()]);
  await checkDeadlines();
  const complaint = await Complaint.findById(id);
  assert.equal(complaint.status, "Escalated");
  assert.equal(complaint.priority, "Critical");
  assert.equal(complaint.history.filter((item) => /Escalated automatically/.test(item.message)).length, 1);
  assert.equal(await Notification.countDocuments({ complaint: id, type: "escalated" }), 1);
});

test("complaints near the deadline warn once, and paused ones never escalate", async () => {
  const near = await submit();
  const paused = await submit();
  await Complaint.updateOne({ _id: near.id }, { slaWarnAt: new Date(Date.now() - 1000) });
  await agent.patch(`/api/complaints/${paused.id}`).send({ status: "Waiting on Customer" }).expect(200);
  await Complaint.updateOne({ _id: paused.id }, { slaDeadline: new Date(Date.now() - HOUR) });
  await checkDeadlines();
  await checkDeadlines();
  assert.equal(await Notification.countDocuments({ complaint: near.id, type: "at-risk" }), 1);
  assert.equal((await Complaint.findById(paused.id)).escalated, false);
});

test("changes made at the same moment are all kept", async () => {
  const { id } = await submit();
  await Promise.all(["one", "two", "three"].map((message) => agent.post(`/api/complaints/${id}/notes`).send({ message }).expect(201)));
  const notes = (await Complaint.findById(id)).history.filter((item) => item.type === "note");
  assert.deepEqual(notes.map((item) => item.message).sort(), ["one", "three", "two"]);
  await assert.rejects(modify("not-an-id", () => {}), /not found/);
});

test("similar complaints are linked", async () => {
  const first = await submit({ subject: "Zebra lamp flickers", text: "The zebra lamp flickers whenever I switch on the radio." });
  const second = await submit({ subject: "Zebra lamp flickering", text: "My zebra lamp flickers when the radio is on." });
  assert.equal(second.saved.similar[0]?.reference, first.complaint.reference);
});

test("lists filter, search, sort and page", async () => {
  await submit({ subject: "Unusual (brackets) here", customer: { name: "Zed Quill", email: "zed@example.com" } });
  const list = (query) => agent.get("/api/complaints").query(query).expect(200);
  assert.equal((await list({ q: "(brackets)" })).body.total, 1);
  assert.equal((await list({ q: "zed quill" })).body.items[0].customer.email, "zed@example.com");
  assert.equal((await list({ q: "zed", status: "Resolved" })).body.total, 0);
  const page = (await list({ limit: 2, sort: "newest" })).body;
  assert.equal(page.items.length, 2);
  assert.ok(page.pages > 1);
  await agent.get("/api/complaints").query({ status: "Bogus" }).expect(400);
  const board = await agent.get("/api/complaints/board").expect(200);
  assert.equal(board.body.columns.length, 6);
});

test("exports escape spreadsheet formulas", async () => {
  await submit({ subject: '=HYPERLINK("http://evil.example")', customer: { name: "Formula", email: "f@example.com" } });
  const res = await agent.get("/api/complaints/export.csv").query({ q: "f@example.com" }).expect(200);
  assert.match(res.headers["content-type"], /text\/csv/);
  assert.ok(res.text.includes(`"'=HYPERLINK(""http://evil.example"")"`));
});

test("bulk changes report what failed", async () => {
  const [a, b] = [await submit(), await submit()];
  const res = await agent
    .post("/api/complaints/bulk")
    .send({ ids: [a.id, b.id, "0".repeat(24)], changes: { status: "In Progress" } })
    .expect(200);
  assert.equal(res.body.updated, 2);
  assert.equal(res.body.failed.length, 1);
});

test("drafts, summaries and a fresh analysis work without an AI key", async () => {
  const { id } = await submit();
  const draft = await agent.post(`/api/complaints/${id}/draft`).send({ tone: "formal" }).expect(200);
  assert.equal(draft.body.source, "rules");
  assert.match(draft.body.text, /^Dear Priya/);
  assert.match((await agent.post(`/api/complaints/${id}/summary`).expect(200)).body.text, /Status is Open/);
  await agent.post(`/api/complaints/${id}/analyze`).expect(200);
});

test("only admins delete, and links to the deleted complaint go too", async () => {
  const { id } = await submit();
  const other = await submit();
  await agent.delete(`/api/complaints/${id}`).expect(403);
  await admin.delete(`/api/complaints/${id}`).expect(204);
  await admin.get(`/api/complaints/${id}`).expect(404);
  const left = await Complaint.findById(other.id);
  assert.equal(left.similar.some((item) => String(item.complaint) === id), false);
});
