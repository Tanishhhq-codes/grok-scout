export class UserError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export function send(res, status, body, headers = {}) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers });
  res.end(JSON.stringify(body));
}

export async function readJson(req, limit = 20_000) {
  if (!String(req.headers["content-type"]).startsWith("application/json")) throw new UserError("Send JSON.", 415);
  let body;
  try {
    body = req.body; // some hosts parse the body before the handler runs
    if (body === undefined) {
      let text = "";
      for await (const chunk of req) {
        text += chunk;
        if (text.length > limit) throw new UserError("Request is too large.", 413);
      }
      body = JSON.parse(text || "{}");
    }
  } catch (err) {
    throw err instanceof UserError ? err : new UserError("Invalid JSON.");
  }
  if (!body || typeof body !== "object") throw new UserError("Invalid JSON.");
  if (JSON.stringify(body).length > limit) throw new UserError("Request is too large.", 413);
  return body;
}

// Best effort: counts live in one server instance. Use a shared store (Redis) for hard limits.
export function rateLimiter({ max, windowMs, now = Date.now }) {
  const hits = new Map();
  return (key) => {
    const t = now();
    if (hits.size > 5000) hits.clear();
    const recent = (hits.get(key) || []).filter((at) => t - at < windowMs);
    if (recent.length >= max) return Math.ceil((windowMs - (t - recent[0])) / 1000);
    hits.set(key, [...recent, t]);
    return 0;
  };
}
