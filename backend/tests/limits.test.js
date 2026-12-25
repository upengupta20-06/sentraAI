const test = require("node:test");
const assert = require("node:assert/strict");
process.env.TEST_RATE_LIMITS = "1";
const h = require("./helpers");

let app;
test.before(async () => {
  await h.startDatabase("limits");
  app = h.createApp();
});
test.after(h.stopDatabase);

test("guessing passwords is cut off after ten failures", async () => {
  const user = await h.createUser("agent");
  const attempt = (password) => h.request(app).post("/api/auth/login").send({ email: user.email, password });
  await attempt(h.PASSWORD).expect(200);
  for (let i = 0; i < 10; i += 1) await attempt("wrong-password").expect(401);
  const blocked = await attempt(h.PASSWORD).expect(429);
  assert.equal(blocked.body.error.code, "RATE_LIMITED");
});

test("staff and visitors on one network don't use up each other's allowance", async () => {
  const { signSession } = require("../services/tokens");
  const user = await h.createUser("agent");
  const cookie = `sentra_session=${signSession(user)}`;
  const remaining = async (headers) => {
    const res = await h.request(app).get("/api/public/config").set(headers).expect(200);
    return Number(res.headers.ratelimit.match(/r=(\d+)/)[1]);
  };
  const visitor = await remaining({});
  const staff = await remaining({ Cookie: cookie });
  assert.equal(staff, 599);
  assert.equal(await remaining({ Cookie: cookie }), 598);
  assert.equal(await remaining({}), visitor - 1);
  // A made-up cookie doesn't earn a fresh allowance.
  assert.equal(await remaining({ Cookie: "sentra_session=made.up.value" }), visitor - 2);
});
