// All user data lives in this browser. Pure functions here so they can be tested in Node.
export const STATUSES = ["new", "saved", "replied", "responded", "call", "skipped"];
export const emptyState = () => ({ version: 1, profile: "", leads: [], searches: [], runs: [] });

const str = (v, max = 600) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v) => (Number.isFinite(v) ? v : 0);
const web = (v) => (/^https?:\/\//i.test(v) ? str(v, 500) : "");

// Imported backups are untrusted, so every field is rebuilt rather than copied.
export function clean(lead) {
  const l = lead || {};
  return {
    id: str(l.id, 40), source: ["hn", "x"].includes(l.source) ? l.source : "x",
    handle: str(l.handle, 40) || "unknown", name: str(l.name, 80), url: web(l.url),
    summary: str(l.summary), whyFit: str(l.whyFit, 300), draft: str(l.draft),
    score: Math.round(Math.min(100, Math.max(0, num(l.score)))), postedAt: num(l.postedAt),
    applyUrl: web(l.applyUrl), email: /^[\w.+-]+@[\w.-]+$/.test(l.email) ? l.email : "",
    cited: l.cited !== false, status: STATUSES.includes(l.status) ? l.status : "new",
    rating: [-1, 1].includes(l.rating) ? l.rating : 0,
    repliedAt: num(l.repliedAt), respondedAt: num(l.respondedAt), callAt: num(l.callAt),
  };
}

export function restore(raw) {
  const s = emptyState();
  if (!raw || raw.version !== 1) return s;
  s.profile = str(raw.profile, 800);
  s.leads = (Array.isArray(raw.leads) ? raw.leads : []).map(clean).filter((l) => l.id);
  s.searches = (Array.isArray(raw.searches) ? raw.searches : []).slice(0, 20)
    .map((q) => ({ query: str(q?.query, 200), source: str(q?.source, 8), days: num(q?.days) })).filter((q) => q.query);
  s.runs = (Array.isArray(raw.runs) ? raw.runs : []).slice(0, 30)
    .map((r) => ({ at: num(r?.at), query: str(r?.query, 200), source: str(r?.source, 8), found: num(r?.found), fresh: num(r?.fresh), costUsd: num(r?.costUsd) }));
  return s;
}

/** Adds unseen leads; returns how many were new. */
export function addLeads(state, incoming) {
  const seen = new Set(state.leads.map((l) => l.id));
  const fresh = incoming.map(clean).filter((l) => l.id && !seen.has(l.id) && seen.add(l.id));
  state.leads.push(...fresh);
  // keep storage bounded: drop the oldest leads you never acted on
  let extra = state.leads.length - 800;
  if (extra > 0) state.leads = state.leads.filter((l) => !(extra > 0 && ["new", "skipped"].includes(l.status) && extra--));
  return fresh.length;
}

export function move(lead, status, now = Date.now()) {
  if (!STATUSES.includes(status)) return;
  lead.status = status;
  const reached = { replied: 1, responded: 2, call: 3 }[status] || 0;
  ["repliedAt", "respondedAt", "callAt"].slice(0, reached).forEach((k) => (lead[k] ||= now));
  if (status === "new" || status === "saved") lead.repliedAt = lead.respondedAt = lead.callAt = 0;
}

export function ranked(leads) {
  const taste = new Map();
  for (const l of leads) if (l.rating) taste.set(l.handle, (taste.get(l.handle) || 0) + (l.rating > 0 ? 8 : -15));
  return leads
    .map((l) => Object.assign(l, { rank: Math.min(100, Math.max(0, l.score + Math.max(-30, Math.min(16, taste.get(l.handle) || 0)))) }))
    .slice().sort((a, b) => b.rank - a.rank || b.postedAt - a.postedAt);
}

export const stats = (s) => ({
  found: s.leads.length,
  replied: s.leads.filter((l) => l.repliedAt).length,
  responded: s.leads.filter((l) => l.respondedAt).length,
  calls: s.leads.filter((l) => l.callAt).length,
  cost: s.runs.reduce((n, r) => n + r.costUsd, 0),
});

export function toCsv(rows) {
  const cols = ["source", "name", "handle", "url", "status", "score", "summary", "draft"];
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
  const q = `(hiring OR "we're hiring" OR "looking for") ${words.join(" ")} since:${since} -filter:replies`;
  return `https://x.com/search?f=live&q=${encodeURIComponent(q)}`;
}

export function leadFromXLink(url, days = 60, now = Date.now()) {
  const m = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/(\w{1,15})\/status\/(\d{15,20})(?:[/?#].*)?$/i.exec(url.trim());
  if (!m) return null;
  const postedAt = Number((BigInt(m[2]) >> 22n) + 1288834974657n);
  if (postedAt > now + 300_000 || now - postedAt > days * 86_400_000) return null;
  return clean({ id: m[2], source: "x", handle: m[1], name: m[1], url: `https://x.com/${m[1]}/status/${m[2]}`, postedAt, score: 50,
    summary: "Added by you from X search.", draft: "Saw your post about hiring. Are you open to a short chat? I can send a work sample.", status: "saved" });
}
