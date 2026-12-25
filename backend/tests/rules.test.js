const test = require("node:test");
const assert = require("node:assert/strict");
require("./helpers");
const { analyzeWithRules, draftWithRules } = require("../ai/rules");
const { scoreAll } = require("../ai/similarity");
const { DEFAULT_SETTINGS } = require("../config/constants");
const sla = require("../services/sla");

const HOUR = 60 * 60 * 1000;

test("rules pick the category, sentiment and severity", () => {
  const cases = [
    ["I was charged twice and want a refund", "Payment Issue", "High", "Neutral"],
    ["My parcel never arrived and the courier was rude", "Delivery Issue", "Medium", "Negative"],
    ["I cannot log in, my password reset fails", "Account Access", "Medium", "Negative"],
    ["The app crashes with an error", "Technical", "Medium", "Negative"],
    ["The blender arrived damaged, it is defective", "Product Quality", "Medium", "Negative"],
    ["Thank you, the staff were excellent", "General", "Medium", "Positive"],
    ["My account was hacked and there is an unauthorised payment", "Payment Issue", "Critical", "Negative"],
  ];
  for (const [text, category, severity, sentiment] of cases) {
    const result = analyzeWithRules(text);
    assert.deepEqual([result.category, result.severity, result.sentiment], [category, severity, sentiment], text);
  }
});

test("a negated compliment counts as negative", () => {
  assert.equal(analyzeWithRules("I am not happy with this").sentiment, "Negative");
});

test("legal and privacy complaints raise the regulatory flag", () => {
  assert.equal(analyzeWithRules("My lawyer will take this to court").regulatoryFlag, true);
  assert.equal(analyzeWithRules("You shared my personal data").regulatoryFlag, true);
  assert.equal(analyzeWithRules("I pursued every option, the issue remains").regulatoryFlag, false);
});

test("drafts address the customer by first name", () => {
  const complaint = {
    reference: "SNT-ABCDEFGH",
    subject: "Charged twice",
    category: "Payment Issue",
    customer: { name: "Priya Nair" },
  };
  for (const tone of ["friendly", "formal", "concise"]) {
    const draft = draftWithRules(complaint, tone, "Acme");
    assert.match(draft, /Priya/);
    assert.match(draft, /SNT-ABCDEFGH/);
    assert.match(draft, /Acme/);
  }
});

test("similar complaints score above unrelated ones", () => {
  const [close, far] = scoreAll("charged twice for one order, please refund", [
    "I have been charged twice for my order and need a refund",
    "The app crashes when I open the settings page",
  ]);
  assert.ok(close > 0.35, `close match scored ${close}`);
  assert.ok(far < 0.1, `unrelated scored ${far}`);
});

test("the shorter of category time and priority limit sets the deadline", () => {
  const start = new Date("2026-01-01T00:00:00Z");
  const base = { slaStartedAt: start, slaPausedMs: 0 };
  const hours = (complaint) => {
    sla.applyDeadline(complaint, DEFAULT_SETTINGS);
    return (complaint.slaDeadline - start) / HOUR;
  };
  assert.equal(hours({ ...base, category: "Delivery Issue", priority: "Medium" }), 24);
  assert.equal(hours({ ...base, category: "Delivery Issue", priority: "Critical" }), 4);
  assert.equal(hours({ ...base, category: "Account Access", priority: "Low" }), 6);
});

test("time spent waiting on the customer doesn't count", () => {
  const start = new Date("2026-01-01T00:00:00Z");
  const complaint = { slaStartedAt: start, slaPausedMs: 0, category: "Delivery Issue", priority: "Medium" };
  sla.applyDeadline(complaint, DEFAULT_SETTINGS);
  sla.pause(complaint, new Date(start.getTime() + 2 * HOUR));
  sla.resume(complaint, DEFAULT_SETTINGS, new Date(start.getTime() + 12 * HOUR));
  assert.equal((complaint.slaDeadline - start) / HOUR, 34);
  assert.equal(complaint.slaPausedAt, null);
});
