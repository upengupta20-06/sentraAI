const test = require("node:test");
const assert = require("node:assert/strict");
const h = require("./helpers");
const User = require("../models/user");
const AuditLog = require("../models/auditLog");

let app;
test.before(async () => {
  await h.startDatabase("auth");
  app = h.createApp();
});
test.after(h.stopDatabase);

test("signing in sets an http-only cookie and never returns the hash", async () => {
  const user = await h.createUser("agent");
  const res = await h
    .request(app)
    .post("/api/auth/login")
    .send({ email: user.email.toUpperCase(), password: h.PASSWORD })
    .expect(200);
  const [cookie] = res.headers["set-cookie"];
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.equal(JSON.stringify(res.body).includes("passwordHash"), false);
});

test("wrong password, unknown email and inactive accounts get the same answer", async () => {
  const active = await h.createUser("agent");
  const inactive = await h.createUser("agent", { active: false });
  const attempts = [
    { email: active.email, password: "wrong-password" },
    { email: "nobody@example.com", password: h.PASSWORD },
    { email: inactive.email, password: h.PASSWORD },
  ];
  const messages = new Set();
  for (const attempt of attempts) {
    const res = await h.request(app).post("/api/auth/login").send(attempt).expect(401);
    messages.add(res.body.error.message);
  }
  assert.equal(messages.size, 1);
  assert.ok((await AuditLog.countDocuments({ action: "auth.failed" })) >= 3);
});

test("query operators in the login body are rejected", async () => {
  await h.request(app).post("/api/auth/login").send({ email: { $ne: null }, password: { $ne: null } }).expect(400);
});

test("staff endpoints need a session", async () => {
  for (const path of ["/api/complaints", "/api/overview", "/api/analytics", "/api/users", "/api/audit"]) {
    await h.request(app).get(path).expect(401);
  }
});

test("a customer tracking token can't be used as a staff session", async () => {
  const { signTrack } = require("../services/tokens");
  const user = await h.createUser("admin");
  await h.request(app).get("/api/users").set("Cookie", `sentra_session=${signTrack(user._id)}`).expect(401);
});

test("roles limit what people can do", async () => {
  const agent = await h.signIn(app, await h.createUser("agent"));
  const viewer = await h.signIn(app, await h.createUser("viewer"));
  await agent.get("/api/users").expect(403);
  await agent.put("/api/settings").send({}).expect(403);
  await viewer.get("/api/complaints").expect(200);
  await viewer.post("/api/complaints").send(h.complaintInput()).expect(403);
  await viewer.get("/api/complaints/export.csv").expect(403);
});

test("requests from other websites are refused", async () => {
  const user = await h.createUser("agent");
  const body = { email: user.email, password: h.PASSWORD };
  await h.request(app).post("/api/auth/login").set("Origin", "https://evil.example").send(body).expect(403);
  await h
    .request(app)
    .post("/api/auth/login")
    .set("Host", "support.example.com")
    .set("Origin", "https://support.example.com")
    .send(body)
    .expect(200);
});

test("changing the password signs out other sessions", async () => {
  const user = await h.createUser("agent");
  const [first, second] = [await h.signIn(app, user), await h.signIn(app, user)];
  await first.post("/api/auth/password").send({ current: "not-it-at-all", next: "a-brand-new-password" }).expect(400);
  await first.post("/api/auth/password").send({ current: h.PASSWORD, next: "short" }).expect(400);
  await first.post("/api/auth/password").send({ current: h.PASSWORD, next: "a-brand-new-password" }).expect(200);
  await first.get("/api/auth/me").expect(200);
  await second.get("/api/auth/me").expect(401);
});

test("new people must replace their temporary password first", async () => {
  const admin = await h.signIn(app, await h.createUser("admin"));
  const created = await admin
    .post("/api/users")
    .send({ name: "New Agent", email: "new@example.com", role: "agent" })
    .expect(201);
  const agent = h.request.agent(app);
  const temporary = created.body.temporaryPassword;
  await agent.post("/api/auth/login").send({ email: "new@example.com", password: temporary }).expect(200);
  const blocked = await agent.get("/api/complaints").expect(403);
  assert.equal(blocked.body.error.code, "PASSWORD_CHANGE_REQUIRED");
  await agent.post("/api/auth/password").send({ current: temporary, next: "my-own-long-password" }).expect(200);
  await agent.get("/api/complaints").expect(200);
  await admin.post("/api/users").send({ name: "Copy", email: "NEW@example.com", role: "agent" }).expect(409);
});

test("deactivating someone ends their session, and the last admin can't be removed", async () => {
  await User.deleteMany({ role: "admin" });
  const adminUser = await h.createUser("admin");
  const agentUser = await h.createUser("agent");
  const admin = await h.signIn(app, adminUser);
  const agent = await h.signIn(app, agentUser);
  await admin.patch(`/api/users/${agentUser._id}`).send({ active: false }).expect(200);
  await agent.get("/api/auth/me").expect(401);
  await admin.patch(`/api/users/${adminUser._id}`).send({ role: "agent" }).expect(409);
  await admin.patch(`/api/users/${adminUser._id}`).send({ active: false }).expect(409);
});
