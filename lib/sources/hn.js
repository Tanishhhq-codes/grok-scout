// The monthly "Ask HN: Who is hiring?" threads, mostly written by founders and hiring engineers.
import { getJson, job, toText } from "./util.js";

const API = "https://hn.algolia.com/api/v1";
const CLOSED = /applications? (are )?(now )?closed|position (has been )?filled/i;

export function parsePost(c) {
  const text = toText(c.comment_text);
  // job posts use the "Company | Role | Place" header; job seekers start with "Location:"
  if (text.length < 40 || CLOSED.test(text) || !text.split("\n")[0].includes("|") || /^(location|seeking)\b/i.test(text)) return null;
  const parts = text.split("\n")[0].split(/\s*\|\s*|\s[–—-]\s/).map((p) => p.replace(/\(?\s*https?:\/\/[^\s)]+\s*\)?/g, "").trim()).filter(Boolean);
  const company = parts[0] && parts[0].length <= 60 ? parts[0] : c.author;
  const rest = parts.slice(1);
  const location = rest.filter((p) => /remote|onsite|on-site|hybrid|india|, [A-Z]{2}\b|london|berlin|york|francisco/i.test(p)).join(", ");
  const title = rest.find((p) => /engineer|developer|intern|designer|scientist|founding|full[- ]?stack|devops|security/i.test(p)) || "Multiple roles";
  const url = `https://news.ycombinator.com/item?id=${encodeURIComponent(c.objectID)}`;
  const found = job({
    id: c.objectID, source: "hn", company, title, location, url, anyTitle: true,
    applyUrl: /https:\/\/[^\s<>()"]+[^\s<>()".,;:]/.exec(text)?.[0],
    email: /[\w.+-]+@[\w-]+(\.[\w-]+)+/.exec(text)?.[0],
    postedAt: c.created_at_i * 1000, summary: text,
  });
  // HN lists several roles in one post, so a mention of interns anywhere counts
  const refused = /\b(no|not (currently )?(hiring|taking|accepting|offering))\s+(any )?(interns?|internships?|juniors?|new grads?)\b/i.test(text);
  if (found && !refused && /\b(interns?|internships?|junior|new grads?)\b/i.test(text)) found.level = "early";
  return found;
}

export async function hn(fetchImpl) {
  const stories = await getJson(`${API}/search_by_date?tags=story,author_whoishiring&hitsPerPage=20`, fetchImpl);
  const threads = stories.hits.filter((s) => /who is hiring/i.test(s.title)).slice(0, 2);
  const pages = await Promise.all(threads.map(async (t) =>
    (await getJson(`${API}/search_by_date?tags=comment,story_${t.objectID}&hitsPerPage=1000`, fetchImpl))
      .hits.filter((c) => String(c.parent_id) === String(t.objectID))));
  const seen = new Set(); // companies repost monthly; newest first
  return pages.flat().sort((a, b) => b.created_at_i - a.created_at_i)
    .filter((c) => !seen.has(c.author) && seen.add(c.author)).map(parsePost);
}
