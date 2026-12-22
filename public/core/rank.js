// Transparent ranking that runs in the browser: your profile never leaves your device.
const ALIASES = {
  "full-stack": ["full-stack", "fullstack", "full stack"],
  frontend: ["frontend", "front-end", "front end"],
  backend: ["backend", "back-end", "back end"],
  node: ["node", "node.js", "nodejs"],
  react: ["react", "react.js", "reactjs", "next.js", "nextjs"],
  javascript: ["javascript", "js"],
  typescript: ["typescript", "ts"],
  go: ["go", "golang"],
  security: ["security", "appsec", "auditor", "audit"],
  web3: ["web3", "blockchain", "crypto", "solana", "ethereum", "smart contract", "defi", "onchain"],
  cloud: ["cloud", "aws", "gcp", "azure", "devops"],
  ai: ["ai", "machine learning", "ml", "llm"],
  game: ["game", "games", "unity", "unreal"],
};
export const SKILLS = ["rust", "solana", "react", "node", "typescript", "javascript", "python", "go", "java", "c++", "mongodb", "postgres", "linux", "aws", "docker", "kubernetes", "security", "web3", "full-stack", "frontend", "backend", "ai", "game"];
// level and remote are filters, not keywords
const STOP = new Set("the and for with job jobs role roles startup hiring looking a an in of to my i at or remote intern interns internship junior engineer developer".split(" "));

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const res = new Map();
const re = (term) => res.get(term) ?? res.set(term, new RegExp(`(?<![\\w+#])(?:${(ALIASES[term] || [term]).map(esc).join("|")})(?![\\w+#])`, "i")).get(term);
export const has = (text, term) => re(term).test(text);

export function terms(input) {
  let text = ` ${String(input).toLowerCase()} `;
  const found = [];
  for (const [term, words] of Object.entries(ALIASES)) {
    if (has(text, term)) { found.push(term); words.forEach((w) => (text = text.replace(new RegExp(`(?<![\\w+#])${esc(w)}(?![\\w+#])`, "g"), " "))); }
  }
  const rest = (text.match(/[a-z][a-z0-9+#.]*/g) || []).map((w) => w.replace(/\.+$/, "")).filter((w) => w.length > 1 && !STOP.has(w));
  return [...new Set([...found, ...rest])];
}

export function score(job, { wanted, mine, seniorOk = false, now = Date.now() }) {
  const head = `${job.title} ${job.tags.join(" ")}`;
  const body = `${head} ${job.summary}`;
  const inHead = wanted.filter((t) => has(head, t));
  const hits = wanted.filter((t) => has(body, t));
  if (wanted.length && !hits.length) return null;
  const skills = mine.filter((t) => has(body, t));
  const age = (now - job.postedAt) / 86_400_000;
  let n = 30;
  if (wanted.length) n += (30 * hits.length) / wanted.length + (15 * inHead.length) / wanted.length;
  n += Math.min(15, skills.length * 5);
  n += age < 3 ? 10 : age < 10 ? 6 : age < 30 ? 2 : 0;
  if (job.level === "early") n += 12;
  else if (job.level === "senior" && !seniorOk) n -= 12;
  if (job.region === "india") n += 5;
  return { score: Math.round(Math.min(100, n)), matched: [...new Set([...hits, ...skills])] };
}

export function search(jobs, { query = "", profile = "", filters = {}, hidden = new Set(), now = Date.now() }) {
  const seniorOk = /\b(senior|staff|principal|lead|manager)\b/i.test(query);
  const wanted = terms(query);
  const mine = terms(profile).filter((t) => SKILLS.includes(t));
  // typing "intern" or "remote" switches the matching filter on
  const early = filters.early || /\b(intern(ship)?s?|junior|fresher|entry)\b/i.test(query);
  const remote = filters.remote || /\bremote\b/i.test(query);
  const out = [], seen = new Set();
  for (const job of jobs) {
    if (hidden.has(job.id)) continue;
    if (early && job.level !== "early") continue;
    if (remote && !job.remote) continue;
    if (filters.open && job.region === "elsewhere") continue;
    if (filters.days && now - job.postedAt > filters.days * 86_400_000) continue;
    if (filters.sources?.length && !filters.sources.includes(job.source)) continue;
    const s = score(job, { wanted, mine, seniorOk, now });
    const key = `${job.company}|${job.title}|${job.location}`.toLowerCase();
    if (s && !seen.has(key) && seen.add(key)) out.push({ ...job, ...s });
  }
  const order = filters.sort === "new" ? (a, b) => b.postedAt - a.postedAt : (a, b) => b.score - a.score || b.postedAt - a.postedAt;
  return out.sort(order);
}

/** Skills the listing mentions that your profile does not: what to check before applying. */
export const gaps = (job, profile) => SKILLS.filter((s) => !["frontend", "backend", "full-stack", "ai", "game"].includes(s) && has(`${job.title} ${job.summary} ${job.tags.join(" ")}`, s) && !has(profile, s));

/** Only claims skills that are in your profile. */
export function draftFor(job, profile) {
  const skills = SKILLS.filter((s) => has(profile, s) && has(`${job.title} ${job.summary} ${job.tags.join(" ")}`, s)).slice(0, 3);
  const role = job.title === "Multiple roles" ? "your open roles" : `the ${job.title} role`;
  return `Hi ${job.company} team, I'm writing about ${role}.${skills.length ? ` I work with ${skills.join(", ")}.` : ""} I'd like to be considered and can send a work sample. Are you open to a short chat?`;
}
