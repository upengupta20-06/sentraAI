import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, toQuery } from "../lib/api";
import { duration, hoursText, initials, timeAgo } from "../lib/format";
import { fillReply } from "../lib/replies";
import { slaState } from "../lib/sla";
import { safeNext } from "../pages/Login";

const HOUR = 60 * 60 * 1000;
const start = Date.parse("2026-01-01T00:00:00Z");
const complaint = (overrides) => ({
  status: "Open",
  slaStartedAt: new Date(start).toISOString(),
  slaWarnAt: new Date(start + 9 * HOUR).toISOString(),
  slaDeadline: new Date(start + 12 * HOUR).toISOString(),
  slaPausedAt: null,
  slaMet: null,
  ...overrides,
});

describe("slaState", () => {
  it("moves from ok to due soon to overdue", () => {
    expect(slaState(complaint(), start + 6 * HOUR)).toMatchObject({ state: "ok", share: 0.5, label: "6h 00m left" });
    expect(slaState(complaint(), start + 9 * HOUR)).toMatchObject({ state: "risk", share: 0.25 });
    expect(slaState(complaint(), start + 13.5 * HOUR)).toMatchObject({ state: "overdue", label: "1h 30m overdue" });
  });

  it("stands still while paused", () => {
    const paused = complaint({ slaPausedAt: new Date(start + 3 * HOUR).toISOString() });
    expect(slaState(paused, start + 40 * HOUR)).toMatchObject({ state: "paused", label: "Paused, 9h 00m left" });
  });

  it("reports how a resolved complaint ended", () => {
    expect(slaState(complaint({ status: "Resolved", slaMet: true })).state).toBe("met");
    expect(slaState(complaint({ status: "Resolved", slaMet: false })).state).toBe("missed");
  });
});

describe("formatting", () => {
  it("writes durations", () => {
    expect(duration(65 * 1000)).toBe("1m 05s");
    expect(duration(26 * HOUR)).toBe("1d 2h");
    expect(duration(-5)).toBe("0m 00s");
    expect(hoursText(null)).toBe("–");
    expect(hoursText(0.5)).toBe("30 min");
    expect(hoursText(72)).toBe("3 days");
  });

  it("writes relative times and initials", () => {
    expect(timeAgo(start, start + 1000)).toBe("just now");
    expect(timeAgo(start, start + 3 * HOUR)).toBe("3 hours ago");
    expect(initials("Lucía de la Romero")).toBe("LD");
    expect(initials("")).toBe("");
  });
});

describe("saved replies", () => {
  it("fills in placeholders and keeps dollar signs as they are", () => {
    const values = { complaint: { reference: "SNT-1", customer: { name: "A$& Nair" } }, agent: "Arjun Mehta" };
    expect(fillReply("Hi {{name}}, {{reference}} – {{agent}}", values)).toBe("Hi A$&, SNT-1 – Arjun");
    expect(fillReply("Hi {{name}}", { ...values, complaint: { customer: { name: "" } } })).toBe("Hi there");
  });
});

describe("safeNext", () => {
  it("only accepts addresses inside the workspace", () => {
    expect(safeNext("/app/queue?view=mine")).toBe("/app/queue?view=mine");
    for (const bad of ["https://evil.example", "//evil.example", "/application", "javascript:alert(1)", null]) {
      expect(safeNext(bad)).toBe("/app");
    }
  });
});

describe("api", () => {
  afterEach(() => vi.unstubAllGlobals());
  const respond = (status, body) =>
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status })));

  it("leaves empty filters out of the address", () => {
    expect(toQuery({ q: "", page: 2, view: null, sort: undefined })).toBe("?page=2");
    expect(toQuery({})).toBe("");
  });

  it("turns error answers into messages a person can read", async () => {
    respond(400, { error: { message: "Enter a name.", code: "INVALID", fields: { name: "Enter a name." } } });
    await expect(api.post("/x")).rejects.toMatchObject({ status: 400, fields: { name: "Enter a name." } });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 502 })));
    await expect(api.get("/x")).rejects.toBeInstanceOf(ApiError);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("failed")));
    await expect(api.get("/x")).rejects.toMatchObject({ code: "OFFLINE" });
  });

  it("accepts answers without a body", async () => {
    respond(204);
    await expect(api.delete("/x")).resolves.toBeNull();
  });
});
