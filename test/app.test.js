import { test } from "node:test";
import assert from "node:assert/strict";
import { createSearch } from "../api/search.js";
import { server } from "../local.js";
import { rankPost, terms, draftFor } from "../lib/rank.js";
import { toText } from "../lib/hn.js";
import { rateLimiter } from "../lib/http.js";
import { verifyLead } from "../lib/verify.js";
import { emptyState, restore, addLeads, move, ranked, stats, toCsv, leadFromXLink, xSearchUrl } from "../public/store.js";

const DAY = 86_400_000;
const idAt = (ms) => String((BigInt(ms) - 1288834974657n) << 22n);
const post = (text, age = DAY) => ({ objectID: "1", author: "bob", parent_id: 9, created_at_i: (Date.now() - age) / 1000, comment_text: text });

async function call(handler, body, headers = {}) {
  const out = {};
  await handler(
    { method: "POST", headers: { "content-type": "application/json", ...headers }, body, socket: {} },
    { writeHead: (status) => (out.status = status), end: (s) => (out.body = JSON.parse(s)) });
  return out;
}

test("decodes HN markup", () => {
  assert.equal(toText('A &amp; B<p><a href="https:&#x2F;&#x2F;x.io">link</a>'), "A & B\n https://x.io");
});

test("ranks matches and ignores unrelated or old posts", () => {
  const opts = { query: "full-stack intern remote", profile: "I use React", days: 30 };
  const good = rankPost(post("Acme | Fullstack Intern | REMOTE<p>React app. jobs@acme.dev https://acme.dev/jobs."), opts);
  assert.equal(good.name, "Acme");
  assert.equal(good.email, "jobs@acme.dev");
  assert.equal(good.applyUrl, "https://acme.dev/jobs");
  const senior = rankPost(post("Beta | Senior Full Stack Engineer | Remote, five years of experience needed"), opts);
  assert.ok(good.score > senior.score);
  assert.equal(rankPost(post("Gamma | Remote sales manager for our international team of people"), opts), null);
  assert.equal(rankPost(post("Acme | Full-stack intern | Remote, come and build with us", 40 * DAY), opts), null);
});

test("skips closed posts, honours refusals and cleans names", () => {
  const opts = { query: "react intern", days: 30 };
  assert.equal(rankPost(post("APPLICATIONS CLOSED | React intern wanted for our small team"), opts), null);
  const no = rankPost(post("Acme ( https://acme.dev ) | React developer. No interns please, thank you"), opts);
  assert.equal(no.name, "Acme");
  assert.match(no.whyFit, /no early-career/);
});

test("matches whole words and never invents skills", () => {
  assert.ok(!terms("go").includes("golang"));
  assert.equal(rankPost(post("Acme is a great company with a good culture and people"), { query: "go", days: 30 }), null);
  assert.doesNotMatch(draftFor("Acme", ""), /I work with/);
});

test("serves the free source without any key", async () => {
  const fetchImpl = async (url) => new Response(JSON.stringify(url.includes("tags=story")
    ? { hits: [{ objectID: "9", title: "Ask HN: Who is hiring?" }] }
    : { hits: [post("Acme | React developer | Remote, small friendly team"), { ...post("a reply that mentions React and remote work"), parent_id: 5 }] }));
  const out = await call(createSearch({ fetchImpl }), { query: "react remote" });
  assert.equal(out.status, 200);
  assert.equal(out.body.leads.length, 1);
});

test("Grok needs the visitor's key and never echoes it", async () => {
  const fetchImpl = async () => new Response("bad key xai-secret-123456", { status: 401 });
  const search = createSearch({ fetchImpl });
  assert.equal((await call(search, { source: "grok", query: "x" })).status, 401);
  const out = await call(search, { source: "grok", query: "x" }, { "x-xai-key": "xai-secret-123456" });
  assert.equal(out.status, 401);
  assert.doesNotMatch(out.body.error, /secret/);
});

test("rate limits each caller", async () => {
  let t = 0;
  const limit = rateLimiter({ max: 2, windowMs: 1000, now: () => t });
  assert.deepEqual([limit("a"), limit("a"), limit("a") > 0, limit("b")], [0, 0, true, 0]);
  t = 1001;
  assert.equal(limit("a"), 0);
});

test("rejects fake or stale X links", () => {
  const check = (postUrl) => verifyLead({ postUrl }, { days: 7 });
  assert.equal(check("https://x.com"), null);
  assert.equal(check(`https://x.com/a/status/${idAt(Date.now() - 30 * DAY)}`), null);
  assert.equal(check(`https://x.com/a/status/${idAt(Date.now() - 1000)}`).handle, "a");
  assert.equal(leadFromXLink(`https://evil.com/a/status/${idAt(Date.now())}`), null);
  assert.match(decodeURIComponent(xSearchUrl("react intern", 7)), /react intern since:/);
});

test("dedupes, tracks the funnel and ranks by taste", () => {
  const s = emptyState();
  const lead = leadFromXLink(`https://x.com/a/status/${idAt(Date.now() - 1000)}`);
  assert.equal(addLeads(s, [lead, lead]), 1);
  move(s.leads[0], "call");
  assert.equal(stats(s).responded, 1);
  s.leads[0].rating = 1;
  assert.equal(ranked(s.leads)[0].rank, 58);
  move(s.leads[0], "saved");
  assert.equal(stats(s).replied, 0);
});

test("sanitises backups and spreadsheet cells", () => {
  const s = restore({ version: 1, leads: [{ id: "1", url: "javascript:alert(1)", email: "a@b.co?bcc=x", status: "nope" }] });
  assert.deepEqual([s.leads[0].url, s.leads[0].email, s.leads[0].status], ["", "", "new"]);
  assert.match(toCsv([{ name: "=HYPERLINK(1)" }]), /"'=HYPERLINK/);
});

test("local server routes pages and hides source files", async (t) => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const get = async (p) => (await fetch(`http://127.0.0.1:${server.address().port}${p}`)).status;
  assert.deepEqual([await get("/"), await get("/app"), await get("/api/health"), await get("/package.json"), await get("/..%2Fpackage.json")], [200, 200, 200, 404, 404]);
});
