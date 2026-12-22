import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createHash, timingSafeEqual } from "node:crypto";
import { STATUSES } from "./db.js";
import { UserError } from "./scout.js";

const STATIC = {
  "/": ["landing.html", "text/html; charset=utf-8"],
  "/app": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript"],
  "/landing.js": ["landing.js", "text/javascript"],
  "/style.css": ["style.css", "text/css"],
  "/landing.css": ["landing.css", "text/css"],
  "/geist.woff2": ["geist.woff2", "font/woff2"],
};
// The homepage is public; the app and every API route need the password.
const PUBLIC = new Set(["/", "/landing.js", "/landing.css", "/geist.woff2"]);
const SECURITY = {
  "content-security-policy": "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

const hash = (s) => createHash("sha256").update(s).digest();

function authorised(req, password) {
  if (!password) return true;
  const decoded = Buffer.from((req.headers.authorization || "").replace(/^Basic /, ""), "base64").toString();
  return timingSafeEqual(hash(decoded.slice(decoded.indexOf(":") + 1)), hash(password));
}

async function jsonBody(req) {
  // Requiring JSON forces a CORS preflight, which blocks cross-site form posts.
  if (!String(req.headers["content-type"]).startsWith("application/json")) throw new UserError("Send JSON.", 415);
  let data = "";
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 20_000) throw new UserError("Request is too large.", 413);
  }
  try { return JSON.parse(data || "{}") ?? {}; } catch { throw new UserError("Invalid JSON."); }
}

export function csv(rows) {
  const cols = ["handle", "name", "url", "status", "rank", "summary", "draft"];
  const cell = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formula injection
    return `"${s.replaceAll('"', '""')}"`;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n");
}

export const createApp = (deps) => createServer(createHandler(deps));

export function createHandler({ db, config, scout }) {
  const publicDir = new URL("../web/", import.meta.url);

  async function api(req, path, url) {
    const m = req.method;
    let id;
    if (path === "/api/state" && m === "GET")
      return { demo: config.demo, model: config.model, budget: config.budget, spentToday: db.spentToday(), profile: db.profile(), stats: db.stats(), searches: db.searches() };
    if (path === "/api/leads" && m === "GET") {
      const status = url.searchParams.get("status");
      return { leads: db.leads(STATUSES.includes(status) ? status : undefined) };
    }
    if (path === "/api/scout" && m === "POST") return scout(await jsonBody(req));
    if (path === "/api/profile" && m === "PUT") {
      db.setProfile(String((await jsonBody(req)).profile ?? "").slice(0, 800));
      return { ok: true };
    }
    if (path === "/api/searches" && m === "POST") {
      const b = await jsonBody(req);
      const q = String(b.query ?? "").trim().slice(0, 200);
      if (!q) throw new UserError("Type a search before saving it.");
      db.saveSearch(q, Math.min(30, Math.max(1, Math.round(Number(b.days)) || 7)));
      return { ok: true };
    }
    if ((id = /^\/api\/searches\/(\d+)$/.exec(path)?.[1])) {
      if (m === "PATCH") { db.setDaily(Number(id), (await jsonBody(req)).daily); return { ok: true }; }
      if (m === "DELETE") { db.deleteSearch(Number(id)); return { ok: true }; }
    }
    if ((id = /^\/api\/leads\/(\d+)$/.exec(path)?.[1]) && m === "PATCH") {
      if (!db.updateLead(id, await jsonBody(req))) throw new UserError("Post not found.", 404);
      return { ok: true };
    }
    throw new UserError("Not found.", 404);
  }

  return async (req, res) => {
    const send = (status, type, body, extra = {}) => {
      res.writeHead(status, { ...SECURITY, "content-type": type, ...extra });
      res.end(body);
    };
    const json = (status, body) => send(status, "application/json", JSON.stringify(body));
    try {
      const url = new URL(req.url, "http://local");
      const path = url.pathname;
      if (path === "/healthz") return json(200, { ok: true });
      // Without a password a live instance only answers to localhost (blocks DNS rebinding).
      if (config.localOnly && !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || ""))
        return json(403, { error: "Set APP_PASSWORD to use this from another host." });
      if (!PUBLIC.has(path) && !authorised(req, config.password))
        return send(401, "text/plain", "Password required", { "www-authenticate": 'Basic realm="Grok Scout"' });
      if (path === "/api/export.csv")
        return send(200, "text/csv; charset=utf-8", csv(db.leads()), { "content-disposition": 'attachment; filename="grok-scout.csv"' });
      if (path.startsWith("/api/")) return json(200, await api(req, path, url));
      const file = STATIC[path];
      if (!file) return json(404, { error: "Not found." });
      send(200, file[1], await readFile(new URL(file[0], publicDir)));
    } catch (err) {
      if (!(err instanceof UserError)) console.error(err.message);
      json(err.status || 500, { error: err.message });
    }
  };
}
