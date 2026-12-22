// Public demo for Vercel: sample data only, one throwaway database per visitor.
// Serverless has no persistent disk, so live mode is deliberately not offered here.
import { randomUUID } from "node:crypto";
import { createHandler } from "../lib/app.js";
import { openDb } from "../lib/db.js";
import { createScout } from "../lib/scout.js";

const config = { demo: true, model: "demo", budget: 0, localOnly: false };
const visitors = new Map();
const MAX_VISITORS = 100;

function sessionFor(req, res) {
  let id = /(?:^|; )sid=([\w-]{36})/.exec(req.headers.cookie || "")?.[1];
  let session = id && visitors.get(id);
  if (!session) {
    id ||= randomUUID();
    res.setHeader("set-cookie", `sid=${id}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=86400`);
    const db = openDb(":memory:");
    session = { db, handle: createHandler({ db, config, scout: createScout({ db, config }) }) };
    visitors.set(id, session);
    if (visitors.size > MAX_VISITORS) {
      const [oldest, { db: old }] = visitors.entries().next().value;
      visitors.delete(oldest);
      old.close();
    }
  }
  return session;
}

export default (req, res) => sessionFor(req, res).handle(req, res);
