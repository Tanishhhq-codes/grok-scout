import { test } from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../lib/db.js";
import { createScout } from "../lib/scout.js";
import { createApp, csv } from "../lib/app.js";
import { parsePostUrl, verifyLead } from "../lib/verify.js";

const idAt = (ms) => String((BigInt(ms) - 1288834974657n) << 22n);
const urlAt = (ms, who = "acme") => `https://x.com/${who}/status/${idAt(ms)}`;
const reply = (results, extra = {}) => async () => new Response(JSON.stringify({ output_text: JSON.stringify({ results }), ...extra }));
const live = { demo: false, budget: 1, apiKey: "test", model: "m", baseUrl: "http://x" };

test("reads creation time from the post id", () => {
  const at = Date.UTC(2026, 0, 15);
  assert.equal(parsePostUrl(urlAt(at)).createdAt, at);
});

test("rejects fake, foreign, stale and future links", () => {
  const check = (postUrl) => verifyLead({ postUrl }, { days: 7 });
  assert.equal(check("https://x.com"), null);
  assert.equal(check(`https://evil.com/a/status/${idAt(Date.now())}`), null);
  assert.equal(check(urlAt(Date.now() - 30 * 86_400_000)), null);
  assert.equal(check(urlAt(Date.now() + 86_400_000)), null);
  assert.equal(check(urlAt(Date.now() - 3_600_000)).handle, "acme");
});

test("dedupes across runs and records cost", async () => {
  const db = openDb(":memory:");
  const scout = createScout({ db, config: live, fetchImpl: reply([{ postUrl: urlAt(Date.now() - 1000), score: 70 }], { usage: { cost_in_usd_ticks: 5e8 } }) });
  assert.equal((await scout({ query: "intern" })).fresh, 1);
  assert.equal((await scout({ query: "intern" })).fresh, 0);
  assert.equal(db.stats().found, 1);
  assert.ok(Math.abs(db.spentToday() - 0.1) < 1e-9);
});

test("stops at the daily budget", async () => {
  const db = openDb(":memory:");
  db.logRun({ query: "q", costUsd: 2 });
  await assert.rejects(createScout({ db, config: live })({ query: "q" }), /budget/);
});

test("keeps funnel milestones and supports undo", () => {
  const db = openDb(":memory:");
  db.addLeads([verifyLead({ postUrl: urlAt(Date.now()), score: 50 }, { days: 7 })]);
  const [{ post_id }] = db.leads();
  db.updateLead(post_id, { status: "call", rating: 1 });
  assert.deepEqual([db.stats().replied, db.stats().responded, db.stats().calls], [1, 1, 1]);
  assert.equal(db.leads()[0].rank, 58);
  db.updateLead(post_id, { status: "saved" });
  assert.equal(db.stats().replied, 0);
});

test("neutralises spreadsheet formulas", () => {
  assert.match(csv([{ name: "=HYPERLINK(1)" }]), /"'=HYPERLINK/);
});

test("requires the password and JSON bodies", async (t) => {
  const db = openDb(":memory:");
  const server = createApp({ db, config: { ...live, password: "pw" }, scout: async () => ({}) });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const authorization = "Basic " + Buffer.from("me:pw").toString("base64");
  assert.equal((await fetch(`${base}/`)).status, 200);
  assert.equal((await fetch(`${base}/app`)).status, 401);
  assert.equal((await fetch(`${base}/api/state`)).status, 401);
  assert.equal((await fetch(`${base}/api/state`, { headers: { authorization } })).status, 200);
  assert.equal((await fetch(`${base}/api/scout`, { method: "POST", headers: { authorization }, body: "{}" })).status, 415);
});
