// Transparent keyword ranking for the free source. No model, no cost.
import { toText } from "./hn.js";

const ALIASES = {
  "full-stack": ["full-stack", "fullstack", "full stack"],
  frontend: ["frontend", "front-end", "front end"],
  backend: ["backend", "back-end", "back end"],
  intern: ["intern", "interns", "internship", "internships"],
  junior: ["junior", "entry level", "entry-level", "new grad", "graduate"],
  node: ["node", "node.js", "nodejs"],
  react: ["react", "react.js", "reactjs"],
  security: ["security", "appsec", "auditor"],
  web3: ["web3", "blockchain", "crypto", "solana", "ethereum"],
  remote: ["remote"],
};
const SKILLS = ["rust", "solana", "react", "node", "typescript", "javascript", "python", "go", "mongodb", "postgres", "linux", "aws", "security", "web3", "full-stack", "frontend", "backend"];
const STOP = new Set(["the", "and", "for", "with", "job", "jobs", "role", "startup", "hiring", "looking", "a", "an", "in", "of", "to", "my", "i"]);

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (text, term) => (ALIASES[term] || [term]).some((w) => new RegExp(`(?<![\\w+#])${escape(w)}(?![\\w+#])`, "i").test(text));

export function terms(input) {
  let text = ` ${String(input).toLowerCase()} `;
  const found = [];
  for (const [term, words] of Object.entries(ALIASES)) {
    if (words.some((w) => has(text, w))) { found.push(term); words.forEach((w) => (text = text.replaceAll(w, " "))); }
  }
  return [...new Set([...found, ...(text.match(/[a-z][a-z0-9+#.]*/g) || []).map((w) => w.replace(/\.+$/, "")).filter((w) => w.length > 1 && !STOP.has(w))])];
}

export function draftFor(company, profile) {
  const skills = SKILLS.filter((s) => has(profile, s)).slice(0, 3);
  const mine = skills.length ? ` I work with ${skills.join(", ")}.` : "";
  return `Hi ${company} team, I saw your hiring post on Hacker News.${mine} Are you open to a short chat about the role? I can send a work sample.`;
}

export function rankPost(post, { query, profile = "", days, now = Date.now() }) {
  const postedAt = post.created_at_i * 1000;
  if (!postedAt || now - postedAt > days * 86_400_000) return null;
  const text = toText(post.comment_text);
  if (text.length < 40 || /applications? (are )?(now )?closed|position (has been )?filled/i.test(text)) return null;
  const wanted = terms(query);
  const hits = wanted.filter((t) => has(text, t));
  // "remote" alone is not a match: something about the work has to match too
  if (!hits.some((t) => t !== "remote") && !(wanted.length === 1 && hits.length)) return null;
  const extra = terms(profile).filter((t) => SKILLS.includes(t) && !hits.includes(t) && has(text, t));

  let score = 20 + Math.round((55 * hits.length) / wanted.length) + Math.min(20, extra.length * 5);
  const early = wanted.includes("intern") || wanted.includes("junior");
  const notes = [];
  const refused = /\b(no|not (currently )?(hiring|taking|accepting|offering))\s+(any )?(interns?|internships?|juniors?|new grads?)\b/i.test(text);
  if (early && refused) { score -= 30; notes.push("says no early-career hires"); }
  else if (early && (has(text, "intern") || has(text, "junior"))) { score += 15; notes.push("mentions early-career roles"); }
  else if (early && /\b(senior|staff|principal|lead)\b/i.test(text)) { score -= 25; notes.push("mentions senior roles"); }
  if (wanted.includes("remote") && !has(text, "remote")) score -= 15;

  const head = text.split("\n")[0];
  const name = head.split(/\s[|–—-]\s|\|/)[0].replace(/\(?\s*https?:\/\/[^\s)]+\s*\)?/g, "").trim().slice(0, 60) || post.author;
  const link = /https?:\/\/[^\s<>()"]+[^\s<>()".,;:]/.exec(text)?.[0];
  const email = /[\w.+-]+@[\w-]+(\.[\w-]+)+/.exec(text)?.[0];
  return {
    id: `hn-${post.objectID}`, source: "hn", handle: post.author, name, postedAt,
    url: `https://news.ycombinator.com/item?id=${encodeURIComponent(post.objectID)}`,
    summary: text.replace(/\s+/g, " ").slice(0, 420),
    whyFit: `Matches ${[...hits, ...extra].join(", ")}${notes.length ? `. Note: ${notes.join(", ")}` : ""}`,
    draft: draftFor(name, profile), score: Math.max(1, Math.min(100, score)),
    applyUrl: link, email,
  };
}
