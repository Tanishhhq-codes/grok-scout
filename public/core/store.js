// Everything the user owns lives in this browser. Pure functions, so Node can test them.
export const STAGES = ["saved", "applied", "replied", "interview", "offer"];
export const emptyState = () => ({ version: 2, profile: "", tracked: [], hidden: [], searches: [], lastVisit: 0 });
export const FOLLOW_UP_DAYS = 5;

const str = (v, max = 600) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v) => (Number.isFinite(v) ? v : 0);
const web = (v) => (/^https:\/\//i.test(v) ? str(v, 500) : "");

// Imported backups are untrusted, so every field is rebuilt rather than copied.
export function clean(raw) {
  const j = raw || {};
  return {
    id: str(j.id, 80), source: str(j.source, 12), company: str(j.company, 80) || "Unknown", title: str(j.title, 140) || "Role",
    location: str(j.location, 120), url: web(j.url), applyUrl: web(j.applyUrl), postedAt: num(j.postedAt),
    summary: str(j.summary, 500), tags: (Array.isArray(j.tags) ? j.tags : []).slice(0, 6).map((t) => str(t, 30)),
    salary: str(j.salary, 60), email: /^[\w.+-]+@[\w.-]+$/.test(j.email) ? j.email : "",
    stage: ["skipped", ...STAGES].includes(j.stage) ? j.stage : "saved",
    notes: str(j.notes, 2000), draft: str(j.draft, 600),
    addedAt: num(j.addedAt), appliedAt: num(j.appliedAt), repliedAt: num(j.repliedAt), interviewAt: num(j.interviewAt), offerAt: num(j.offerAt), touchedAt: num(j.touchedAt),
  };
}

const MILESTONES = ["appliedAt", "repliedAt", "interviewAt", "offerAt"];
export function setStage(item, stage, now = Date.now()) {
  if (stage !== "skipped" && !STAGES.includes(stage)) return;
  item.stage = stage;
  item.touchedAt = now;
  const reached = STAGES.indexOf(stage); // saved=0 applied=1 ...
  MILESTONES.slice(0, Math.max(0, reached)).forEach((k) => (item[k] ||= now));
  if (stage === "saved") MILESTONES.forEach((k) => (item[k] = 0));
}

export function track(state, job, stage = "saved", now = Date.now()) {
  let item = state.tracked.find((t) => t.id === job.id);
  if (!item) state.tracked.push((item = clean({ ...job, stage: "saved", addedAt: now })));
  if (stage !== item.stage) setStage(item, stage, now);
  return item;
}

export const needsFollowUp = (t, now = Date.now()) => t.stage === "applied" && now - t.touchedAt > FOLLOW_UP_DAYS * 86_400_000;

export function stats(state, now = Date.now()) {
  const t = state.tracked;
  const count = (k) => t.filter((x) => x[k]).length;
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const end = now - (7 - i) * 7 * 86_400_000;
    return t.filter((x) => x.appliedAt > end - 7 * 86_400_000 && x.appliedAt <= end).length;
  });
  return { saved: t.filter((x) => x.stage !== "skipped").length, applied: count("appliedAt"), replied: count("repliedAt"), interviews: count("interviewAt"), offers: count("offerAt"), weeks };
}

export function restore(raw) {
  const s = emptyState();
  if (!raw || ![1, 2].includes(raw.version)) return s;
  s.profile = str(raw.profile, 800);
  if (raw.version === 1) {
    // carry over anything the user acted on in the previous release
    const stage = { saved: "saved", replied: "applied", responded: "replied", call: "interview", skipped: "skipped" };
    s.tracked = (Array.isArray(raw.leads) ? raw.leads : []).filter((l) => stage[l?.status]).map((l) => clean({
      id: l.source === "x" ? `x:${l.id}` : String(l.id).replace("hn-", "hn:"), source: l.source, company: l.name || l.handle, title: "Saved lead",
      url: l.url, applyUrl: l.applyUrl || l.url, postedAt: l.postedAt, summary: l.summary, email: l.email, draft: l.draft, stage: stage[l.status],
      appliedAt: l.repliedAt, repliedAt: l.respondedAt, interviewAt: l.callAt, touchedAt: l.callAt || l.respondedAt || l.repliedAt,
    }));
  } else {
    s.tracked = (Array.isArray(raw.tracked) ? raw.tracked : []).slice(0, 2000).map(clean).filter((t) => t.id);
    s.hidden = (Array.isArray(raw.hidden) ? raw.hidden : []).slice(-2000).map((h) => str(h, 80));
    s.lastVisit = num(raw.lastVisit);
  }
  s.searches = (Array.isArray(raw.searches) ? raw.searches : []).map((q) => str(q?.query ?? q, 200)).filter(Boolean).slice(0, 12);
  return s;
}

export function toCsv(rows) {
  const cols = ["company", "title", "location", "stage", "source", "url", "notes"];
  const cell = (v) => {
    let t = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; // stop spreadsheet formula injection
    return `"${t.replaceAll('"', '""')}"`;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n");
}

export function xSearchUrl(query, days, now = Date.now()) {
  const since = new Date(now - days * 86_400_000).toISOString().slice(0, 10);
  const words = query.replace(/["()]/g, " ").replace(/\b(hiring|startup|job|jobs)\b/gi, " ").trim().split(/\s+/).filter(Boolean).slice(0, 4);
  return `https://x.com/search?f=live&q=${encodeURIComponent(`(hiring OR "we're hiring" OR "looking for") ${words.join(" ")} since:${since} -filter:replies`)}`;
}

export function fromXLink(url, now = Date.now()) {
  const m = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/(\w{1,15})\/status\/(\d{15,20})(?:[/?#].*)?$/i.exec(String(url).trim());
  if (!m) return null;
  const postedAt = Number((BigInt(m[2]) >> 22n) + 1288834974657n);
  if (postedAt > now + 300_000 || now - postedAt > 60 * 86_400_000) return null;
  const link = `https://x.com/${m[1]}/status/${m[2]}`;
  return clean({ id: `x:${m[2]}`, source: "x", company: `@${m[1]}`, title: "Hiring post on X", url: link, applyUrl: link, postedAt });
}
