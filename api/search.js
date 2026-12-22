import { UserError, readJson, send, rateLimiter } from "../lib/http.js";
import { hiringPosts } from "../lib/hn.js";
import { rankPost } from "../lib/rank.js";
import { callGrok, parseResponse } from "../lib/grok.js";
import { verifyLead } from "../lib/verify.js";

const MODEL = process.env.GROK_MODEL || "grok-4.7";
const BASE = process.env.XAI_BASE_URL || "https://api.grok.com/v1";

export function createSearch({ fetchImpl = fetch, limit = rateLimiter({ max: 15, windowMs: 60_000 }) } = {}) {
  return async (req, res) => {
    try {
      if (req.method !== "POST") throw new UserError("Use POST.", 405);
      const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "?").split(",")[0];
      const wait = limit(ip);
      if (wait) return send(res, 429, { error: `Too many searches. Try again in ${wait}s.` }, { "retry-after": String(wait) });

      const body = await readJson(req);
      const text = (v, max) => String(v ?? "").trim().slice(0, max);
      const query = text(body.query, 200);
      const profile = text(body.profile, 800);
      if (!query) throw new UserError("Type what you are looking for first.");
      const source = body.source === "grok" ? "grok" : "hn";
      const days = Math.min(source === "hn" ? 60 : 30, Math.max(1, Math.round(Number(body.days)) || 30));

      if (source === "hn") {
        const leads = (await hiringPosts(fetchImpl))
          .map((p) => rankPost(p, { query, profile, days })).filter(Boolean)
          .sort((a, b) => b.score - a.score || b.postedAt - a.postedAt)
          // companies repost every month: keep one listing per author
          .filter((l, i, all) => all.findIndex((o) => o.handle === l.handle) === i)
          .slice(0, 25);
        return send(res, 200, { leads, rejected: 0, costUsd: 0 });
      }

      // The visitor's own key: used for this one call, never stored or logged.
      const apiKey = req.headers["x-xai-key"];
      if (!apiKey || !/^[\x21-\x7e]{10,300}$/.test(apiKey)) throw new UserError("Add your xAI key to use Grok search.", 401);
      const list = (v) => (Array.isArray(v) ? v.slice(0, 5).map((x) => text(x, 300)) : []);
      const data = await callGrok({ query, profile, days, liked: list(body.liked), disliked: list(body.disliked) },
        { apiKey, model: MODEL, baseUrl: BASE }, fetchImpl);
      const parsed = parseResponse(data);
      const leads = parsed.results.map((r) => verifyLead(r, { days, citedIds: parsed.citedIds })).filter(Boolean)
        .map(({ postId, ...l }) => ({ id: postId, source: "x", ...l }));
      send(res, 200, { leads, rejected: parsed.results.length - leads.length, costUsd: parsed.costUsd });
    } catch (err) {
      const known = err instanceof UserError;
      if (!known) console.error("search failed:", err.name); // name only, no request data
      send(res, known ? err.status : 500, { error: known ? err.message : "Search failed. Try again shortly." });
    }
  };
}

export const config = { maxDuration: 300 };
export default createSearch();
