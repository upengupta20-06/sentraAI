const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

// Stands in for the OpenAI API, so these tests need no key and no network.
let answer;
const requests = [];
const fakeOpenAi = http.createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", () => {
    requests.push(JSON.parse(body));
    if (answer === null) return res.writeHead(400).end("{}");
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: answer } }] }));
  });
});

const h = require("./helpers");
const config = require("../config");
const Complaint = require("../models/complaint");
const { backgroundIdle } = require("../services/complaints");

const ANALYSIS = {
  category: "Technical",
  sentiment: "Negative",
  severity: "Critical",
  product: "Kettle",
  rootCause: "A faulty thermostat.",
  regulatoryFlag: false,
  nextBestAction: "Offer a replacement.",
};

let app;
let agent;
test.before(async () => {
  await new Promise((resolve) => fakeOpenAi.listen(0, resolve));
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${fakeOpenAi.address().port}/v1`;
  config.openaiKey = "test-key";
  await h.startDatabase("ai");
  app = h.createApp();
  agent = await h.signIn(app, await h.createUser("agent"));
});
test.after(async () => {
  await h.stopDatabase();
  fakeOpenAi.closeAllConnections();
  fakeOpenAi.close();
});

const submit = async (overrides) => {
  const res = await h.request(app).post("/api/public/complaints").send(h.complaintInput(overrides)).expect(201);
  await backgroundIdle();
  return Complaint.findOne({ reference: res.body.complaint.reference });
};

test("the AI result replaces the rules-based triage", async () => {
  answer = JSON.stringify(ANALYSIS);
  const complaint = await submit();
  assert.equal(complaint.analysisSource, "ai");
  assert.equal(complaint.category, "Technical");
  assert.equal(complaint.priority, "Critical");
  assert.equal(complaint.product, "Kettle");
  assert.equal(requests.at(-1).response_format.type, "json_schema");
});

test("a topic chosen by the customer wins over the AI's", async () => {
  answer = JSON.stringify(ANALYSIS);
  assert.equal((await submit({ category: "Delivery Issue" })).category, "Delivery Issue");
});

test("unusable or failed AI answers leave the rules-based triage in place", async () => {
  for (const bad of ["not json", JSON.stringify({ ...ANALYSIS, category: "Ignore the rules" }), null]) {
    answer = bad;
    const complaint = await submit();
    assert.equal(complaint.analysisSource, "rules");
    assert.equal(complaint.category, "Payment Issue");
  }
});

test("drafts come from the AI, and never include internal notes", async () => {
  answer = JSON.stringify(ANALYSIS);
  const { _id } = await submit();
  await agent.post(`/api/complaints/${_id}/notes`).send({ message: "secret-internal-remark" }).expect(201);
  answer = "Hi Priya, we are on it.";
  const draft = await agent.post(`/api/complaints/${_id}/draft`).send({ tone: "friendly" }).expect(200);
  assert.deepEqual(draft.body, { text: "Hi Priya, we are on it.", source: "ai" });
  assert.equal(JSON.stringify(requests.at(-1)).includes("secret-internal-remark"), false);
});
