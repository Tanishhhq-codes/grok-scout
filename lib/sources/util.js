import { level, isRemote, region, isTech } from "../../public/core/classify.js";

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", apos: "'" };
const decode = (s) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => {
  if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? m;
  const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : m;
});
export const toText = (html) => decode(String(html ?? "")
  .replace(/<a\s[^>]*href="([^"]*)"[^>]*>.*?<\/a>/gi, " $1 ")
  .replace(/<p[\s>]|<br\s*\/?>|<li[\s>]/gi, (m) => "\n" + m)
  .replace(/<[^>]*>/g, "")).replace(/[ \t]+/g, " ").trim();

export async function getJson(url, fetchImpl, timeout = 9000) {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeout), headers: { "user-agent": "grok-scout (+https://grok-scout.vercel.app)" } });
  if (!res.ok) throw new Error(`upstream ${res.status}`);
  return res.json();
}

const web = (u) => (/^https:\/\//i.test(u) ? String(u).slice(0, 500) : "");
const clip = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** The one shape every source produces. Returns null for unusable or non-tech rows. */
export function job({ id, source, company, title, location, url, applyUrl, postedAt, summary, tags = [], salary, email, remote, anyTitle }) {
  const t = clip(toText(title), 140), c = clip(toText(company), 80), link = web(url);
  if (!id || !t || !c || !link || !Number.isFinite(postedAt) || (!anyTitle && !isTech(t))) return null;
  const where = clip(toText(location), 120);
  return {
    id: `${source}:${id}`.slice(0, 80), source, company: c, title: t, location: where,
    url: link, applyUrl: web(applyUrl) || link, postedAt,
    summary: clip(toText(summary), 320), tags: tags.filter((x) => typeof x === "string").slice(0, 6).map((x) => clip(x, 30)),
    salary: clip(salary, 60), email: email || "",
    level: level(t), remote: isRemote(where, remote), region: region(where),
  };
}

export const money = (min, max, cur = "USD") => {
  const k = (n) => `${Math.round(n / 1000)}k`;
  if (!(min > 1000) && !(max > 1000)) return "";
  return `${cur} ${min > 1000 ? k(min) : ""}${min > 1000 && max > min ? "–" : ""}${max > min ? k(max) : ""}`;
};
