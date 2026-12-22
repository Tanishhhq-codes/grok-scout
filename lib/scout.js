import { callGrok, demoResponse, parseResponse } from "./grok.js";
import { verifyLead } from "./verify.js";

export class UserError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export function createScout({ db, config, fetchImpl }) {
  let busy = false; // one run at a time keeps the budget check honest

  return async function scout({ query, days }) {
    query = String(query ?? "").trim().slice(0, 200);
    days = Math.min(30, Math.max(1, Math.round(Number(days)) || 7));
    if (!query) throw new UserError("Type what you are looking for first.");
    if (busy) throw new UserError("A search is already running. Wait for it to finish.", 409);
    if (!config.demo && db.spentToday() >= config.budget)
      throw new UserError(`Daily budget of $${config.budget} reached. It resets at 00:00 UTC.`, 429);
    busy = true;
    let usage = {};
    try {
      const input = { query, days, profile: db.profile(), liked: db.examples(1), disliked: db.examples(-1) };
      const data = config.demo ? demoResponse(input) : await callGrok(input, config, fetchImpl);
      usage = { costUsd: (data.usage?.cost_in_usd_ticks || 0) / 1e10 }; // record spend even if parsing fails
      const parsed = parseResponse(data);
      const leads = parsed.results.map((r) => verifyLead(r, { days, citedIds: parsed.citedIds })).filter(Boolean);
      // demo posts get new ids each run, so keep one per sample author
      const known = config.demo ? new Set(db.leads().map((l) => l.handle)) : new Set();
      const freshIds = db.addLeads(leads.filter((l) => !known.has(l.handle)));
      const summary = {
        query, found: leads.length, fresh: freshIds.length, rejected: parsed.results.length - leads.length,
        costUsd: parsed.costUsd, postsFetched: parsed.postsFetched,
      };
      db.logRun(summary);
      return { ...summary, freshIds };
    } catch (err) {
      db.logRun({ query, error: err.message, ...usage });
      throw err;
    } finally {
      busy = false;
    }
  };
}
