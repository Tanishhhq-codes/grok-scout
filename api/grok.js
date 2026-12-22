import { UserError, readJson, send, rateLimiter } from "../lib/http.js";
import { callGrok, parseResponse } from "../lib/grok.js";
import { verifyLead } from "../lib/verify.js";

const MODEL = process.env.GROK_MODEL || "grok-4.7";
const BASE = process.env.XAI_BASE_URL || "https://api.x.ai/v1";

export function createGrok({ fetchImpl = fetch, limit = rateLimiter({ max: 10, windowMs: 60_000 }) } = {}) {
  return async (req, res) => {
    try {
      if (req.method !== "POST") throw new UserError("Use POST.", 405);
      const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "?").split(",")[0];
      const wait = limit(ip);
      if (wait) return send(res, 429, { error: `Too many searches. Try again in ${wait}s.` }, { "retry-after": String(wait) });

      // The visitor's own key: used for this one call, never stored or logged.
      const apiKey = req.headers["x-xai-key"];
      if (!apiKey || !/^[\x21-\x7e]{10,300}$/.test(apiKey)) throw new UserError("Add your xAI key to use Grok search.", 401);
      const body = await readJson(req);
      const text = (v, max) => String(v ?? "").trim().slice(0, max);
      const query = text(body.query, 200);
      if (!query) throw new UserError("Type what you are looking for first.");
      const days = Math.min(30, Math.max(1, Math.round(Number(body.days)) || 7));
      const data = await callGrok({ query, profile: text(body.profile, 800), days }, { apiKey, model: MODEL, baseUrl: BASE }, fetchImpl);
      const parsed = parseResponse(data);
      const leads = parsed.results.map((r) => verifyLead(r, { days, citedIds: parsed.citedIds })).filter(Boolean);
      send(res, 200, { leads, rejected: parsed.results.length - leads.length, costUsd: parsed.costUsd });
    } catch (err) {
      const known = err instanceof UserError;
      if (!known) console.error("grok failed:", err.name); // name only, no request data
      send(res, known ? err.status : 500, { error: known ? err.message : "Search failed. Try again shortly." });
    }
  };
}

export const config = { maxDuration: 300 };
export default createGrok();
