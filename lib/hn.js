// Free source: the monthly "Ask HN: Who is hiring?" threads via HN's public search API.
import { UserError } from "./http.js";

const API = "https://hn.algolia.com/api/v1";
const CACHE_MS = 15 * 60_000;
let cache;

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", apos: "'" };
export const toText = (html) => String(html ?? "")
  .replace(/<a\s[^>]*href="([^"]*)"[^>]*>.*?<\/a>/gi, " $1 ")
  .replace(/<p>|<br\s*\/?>/gi, "\n")
  .replace(/<[^>]*>/g, "")
  .replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => {
    if (e[0] !== "#") return ENTITIES[e] ?? m;
    const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : m;
  })
  .trim();

async function getJson(url, fetchImpl) {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new UserError("Hacker News search is unavailable right now. Try again shortly.", 502);
  return res.json();
}

export async function hiringPosts(fetchImpl = fetch) {
  if (cache && Date.now() - cache.at < CACHE_MS && cache.fetchImpl === fetchImpl) return cache.posts;
  const stories = await getJson(`${API}/search_by_date?tags=story,author_whoishiring&hitsPerPage=20`, fetchImpl);
  const threads = stories.hits.filter((s) => /who is hiring/i.test(s.title)).slice(0, 2);
  const pages = await Promise.all(threads.map((t) =>
    getJson(`${API}/search_by_date?tags=comment,story_${t.objectID}&hitsPerPage=1000`, fetchImpl)
      // only top-level comments are job posts; replies are discussion
      .then((page) => page.hits.filter((c) => String(c.parent_id) === String(t.objectID)))));
  const posts = pages.flat();
  cache = { at: Date.now(), posts, fetchImpl };
  return posts;
}
