import { test } from "node:test";
import assert from "node:assert/strict";
import { server } from "../local.js";
import { createHandler } from "../api/feed.js";
import { createGrok } from "../api/grok.js";
import { createFeed } from "../lib/feed.js";
import { job, toText } from "../lib/sources/util.js";
import { parsePost } from "../lib/sources/hn.js";
import { fetchBoards } from "../lib/sources/boards.js";
import { rateLimiter } from "../lib/http.js";
import { verifyLead } from "../lib/verify.js";
import { level, region } from "../public/core/classify.js";
import { search, terms, draftFor, gaps } from "../public/core/rank.js";
import { emptyState, restore, track, setStage, stats, needsFollowUp, toCsv, fromXLink, xSearchUrl } from "../public/core/store.js";

const DAY = 86_400_000;
const idAt = (ms) => String((BigInt(ms) - 1288834974657n) << 22n);
const make = (over = {}) => job({ id: over.id || "1", source: "greenhouse", company: "Acme", title: "Software Engineer Intern", location: "Remote - India", url: "https://acme.dev/j/1", postedAt: Date.now() - DAY, summary: "React and Rust", ...over });

async function call(handler, req) {
  const out = {};
  await handler({ headers: {}, socket: {}, ...req }, { writeHead: (status, headers) => Object.assign(out, { status, headers }), end: (s) => (out.body = JSON.parse(s)) });
  return out;
}

test("classifies level and region", () => {
  assert.deepEqual(["Software Intern", "Senior Engineer", "Engineer", "Internal Tools Engineer"].map(level), ["early", "senior", "mid", "mid"]);
  assert.deepEqual(["Bengaluru", "Remote - Worldwide", "Remote", "Remote - US"].map(region), ["india", "global", "check", "elsewhere"]);
});

test("normalises listings and rejects unsafe or non-tech ones", () => {
  assert.equal(toText("&lt;p&gt;A &amp; B"), "<p>A & B");
  assert.equal(make({ url: "javascript:alert(1)" }), null);
  assert.equal(make({ title: "Account Executive" }), null);
  assert.equal(make({ title: "People Operations Intern" }), null);
  assert.equal(make().region, "india");
});

test("parses Hacker News posts", () => {
  const post = (text) => parsePost({ objectID: "5", author: "bob", created_at_i: Date.now() / 1000, comment_text: text });
  const ok = post("Acme ( https://acme.dev ) | Full Stack Engineer | REMOTE<p>Interns welcome. jobs@acme.dev");
  assert.deepEqual([ok.company, ok.title, ok.level, ok.email], ["Acme", "Full Stack Engineer", "early", "jobs@acme.dev"]);
  assert.equal(post("Beta | Engineer | Remote. No interns please, thank you very much").level, "mid");
  assert.equal(post("Location: Abuja, Nigeria. Remote: yes. I am looking for engineering work"), null);
  assert.equal(post("Gamma | Engineer | APPLICATIONS CLOSED, thank you all for applying"), null);
});

test("one broken company board does not fail the source", async () => {
  const fetchImpl = async (url) => url.includes("stripe")
    ? new Response(JSON.stringify({ jobs: [{ id: 1, title: "Backend Engineer", location: { name: "India" }, absolute_url: "https://stripe.com/1", first_published: new Date().toISOString() }] }))
    : new Response("no", { status: 404 });
  assert.equal((await fetchBoards("greenhouse", fetchImpl)).length, 1);
});

test("caches feeds and serves stale data when the source fails", async () => {
  let t = Date.now(), calls = 0, broken = false;
  const sources = { a: { ttl: 60, load: async () => { calls++; if (broken) throw new Error("down"); return [make()]; } } };
  const feed = createFeed({ sources, now: () => t });
  await Promise.all([feed("a"), feed("a")]);
  assert.equal(calls, 1);
  t += 61_000; broken = true;
  assert.equal((await feed("a")).stale, true);
});

test("feed API validates input and sets CDN caching", async () => {
  const handler = createHandler(async () => ({ at: 1, jobs: [make()], stale: false }));
  assert.equal((await call(handler, { method: "GET", url: "/api/feed?source=constructor" })).status, 400);
  const ok = await call(handler, { method: "GET", url: "/api/feed?source=hn" });
  assert.match(ok.headers["cache-control"], /s-maxage=3600/);
});

test("ranks, filters and dedupes", () => {
  const jobs = [make(), make({ id: "2" }), make({ id: "3", title: "Senior Sales Engineer", location: "Remote - US", summary: "" })];
  assert.equal(search(jobs, { query: "react intern" }).length, 1);
  assert.equal(search(jobs, { query: "", filters: { open: true } }).length, 1);
  assert.equal(search(jobs, { query: "haskell" }).length, 0);
  assert.equal(search(jobs, { query: "", hidden: new Set([jobs[0].id, jobs[1].id, jobs[2].id]) }).length, 0);
  assert.ok(!terms("google").includes("go"));
});

test("ranks early-career above senior by default", () => {
  const jobs = [make({ id: "s", title: "Senior Software Engineer" }), make({ id: "e" })];
  assert.equal(search(jobs, {})[0].level, "early");
});

test("drafts never invent skills and gaps are honest", () => {
  assert.doesNotMatch(draftFor(make(), ""), /I work with/);
  assert.match(draftFor(make(), "I use React"), /I work with react/);
  assert.deepEqual(gaps(make(), "I use React"), ["rust"]);
});

test("tracks the pipeline and flags follow-ups", () => {
  const s = emptyState();
  const item = track(s, make(), "applied");
  track(s, make(), "applied");
  assert.equal(s.tracked.length, 1);
  assert.equal(needsFollowUp(item, Date.now() + 6 * DAY), true);
  setStage(item, "interview");
  assert.deepEqual([stats(s).replied, stats(s).interviews, stats(s).weeks[7]], [1, 1, 1]);
  setStage(item, "saved");
  assert.equal(stats(s).applied, 0);
});

test("migrates old data and sanitises backups", () => {
  const old = restore({ version: 1, profile: "me", leads: [{ id: "hn-9", source: "hn", name: "Acme", status: "replied", url: "https://x.dev" }, { id: "n", status: "new" }] });
  assert.deepEqual([old.tracked.length, old.tracked[0].stage, old.profile], [1, "applied", "me"]);
  const bad = restore({ version: 2, tracked: [{ id: "1", url: "javascript:alert(1)", email: "a@b.co?bcc=x", stage: "nope" }] });
  assert.deepEqual([bad.tracked[0].url, bad.tracked[0].email, bad.tracked[0].stage], ["", "", "saved"]);
  assert.match(toCsv([{ company: "=HYPERLINK(1)" }]), /"'=HYPERLINK/);
});

test("checks X links", () => {
  assert.equal(verifyLead({ postUrl: `https://x.com/a/status/${idAt(Date.now() - 30 * DAY)}` }, { days: 7 }), null);
  assert.equal(fromXLink(`https://evil.com/a/status/${idAt(Date.now())}`), null);
  assert.equal(fromXLink(`https://x.com/a/status/${idAt(Date.now() - 1000)}`).company, "@a");
  assert.match(decodeURIComponent(xSearchUrl("react intern", 7)), /react intern since:/);
});

test("Grok needs the visitor's key and never echoes it", async () => {
  const grok = createGrok({ fetchImpl: async () => new Response("bad key xai-secret-123456", { status: 401 }) });
  const req = { method: "POST", body: { query: "x" }, headers: { "content-type": "application/json" } };
  assert.equal((await call(grok, req)).status, 401);
  const out = await call(grok, { ...req, headers: { ...req.headers, "x-xai-key": "xai-secret-123456" } });
  assert.doesNotMatch(out.body.error, /secret/);
});

test("rate limits each caller", () => {
  const limit = rateLimiter({ max: 2, windowMs: 1000, now: () => 0 });
  assert.deepEqual([limit("a"), limit("a"), limit("a") > 0, limit("b")], [0, 0, true, 0]);
});

test("local server routes pages and hides source files", async (t) => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const get = async (p) => (await fetch(`http://127.0.0.1:${server.address().port}${p}`)).status;
  assert.deepEqual(await Promise.all(["/", "/app", "/privacy", "/core/rank.js", "/views/discover.js", "/package.json", "/core/..%2F..%2Fpackage.json"].map(get)), [200, 200, 200, 200, 200, 404, 404]);
});
