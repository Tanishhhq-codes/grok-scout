import { DatabaseSync } from "node:sqlite";

export const STATUSES = ["new", "saved", "replied", "responded", "call", "skipped"];

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS leads (
      post_id TEXT PRIMARY KEY, handle TEXT NOT NULL, name TEXT, url TEXT, summary TEXT, why_fit TEXT,
      draft TEXT, score INTEGER, cited INTEGER, posted_at INTEGER, found_at INTEGER,
      status TEXT NOT NULL DEFAULT 'new', rating INTEGER NOT NULL DEFAULT 0,
      replied_at INTEGER, responded_at INTEGER, call_at INTEGER);
    CREATE TABLE IF NOT EXISTS searches (
      id INTEGER PRIMARY KEY, query TEXT NOT NULL, days INTEGER NOT NULL, daily INTEGER NOT NULL DEFAULT 0,
      last_run INTEGER, UNIQUE(query, days));
    CREATE TABLE IF NOT EXISTS runs (
      id INTEGER PRIMARY KEY, at INTEGER, query TEXT, found INTEGER, fresh INTEGER, rejected INTEGER,
      cost_usd REAL, posts_fetched INTEGER, error TEXT);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
  `);
  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const get = (sql, ...p) => db.prepare(sql).get(...p);
  const run = (sql, ...p) => db.prepare(sql).run(...p);

  // Ranking = model score, nudged by how you rated this author before.
  const LEADS = `SELECT l.*, MAX(0, MIN(100, l.score + COALESCE(
      (SELECT MAX(-30, MIN(16, SUM(CASE rating WHEN 1 THEN 8 WHEN -1 THEN -15 ELSE 0 END)))
       FROM leads o WHERE o.handle = l.handle COLLATE NOCASE), 0))) AS rank FROM leads l`;

  return {
    close: () => db.close(),
    profile: () => get("SELECT value FROM settings WHERE key='profile'")?.value ?? "",
    setProfile: (v) => run("INSERT INTO settings VALUES('profile',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", v),

    /** Inserts unseen posts only; returns the ids that were new. */
    addLeads: (leads) => leads.filter((l) => run(
      `INSERT OR IGNORE INTO leads(post_id,handle,name,url,summary,why_fit,draft,score,cited,posted_at,found_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      l.postId, l.handle, l.name, l.url, l.summary, l.whyFit, l.draft, l.score, l.cited ? 1 : 0, l.postedAt, Date.now(),
    ).changes).map((l) => l.postId),
    leads: (status) => status
      ? all(`${LEADS} WHERE status=? ORDER BY rank DESC, posted_at DESC`, status)
      : all(`${LEADS} ORDER BY rank DESC, posted_at DESC`),
    updateLead(id, { status, rating, draft }) {
      if (!get("SELECT 1 FROM leads WHERE post_id=?", id)) return false;
      const now = Date.now();
      if (STATUSES.includes(status)) {
        run("UPDATE leads SET status=? WHERE post_id=?", status, id);
        // Milestones are kept once reached, so the funnel counts stay accurate.
        const reached = { replied: 1, responded: 2, call: 3 }[status] || 0;
        ["replied_at", "responded_at", "call_at"].slice(0, reached)
          .forEach((col) => run(`UPDATE leads SET ${col}=COALESCE(${col},?) WHERE post_id=?`, now, id));
        // Moving back before "replied" is an undo.
        if (status === "new" || status === "saved") run("UPDATE leads SET replied_at=NULL,responded_at=NULL,call_at=NULL WHERE post_id=?", id);
      }
      if ([-1, 0, 1].includes(rating)) run("UPDATE leads SET rating=? WHERE post_id=?", rating, id);
      if (typeof draft === "string") run("UPDATE leads SET draft=? WHERE post_id=?", draft.slice(0, 280), id);
      return true;
    },
    examples: (rating) => all("SELECT summary FROM leads WHERE rating=? ORDER BY found_at DESC LIMIT 5", rating).map((r) => r.summary),

    searches: () => all("SELECT * FROM searches ORDER BY id DESC"),
    saveSearch: (q, days) => run("INSERT OR IGNORE INTO searches(query,days) VALUES(?,?)", q, days),
    setDaily: (id, on) => run("UPDATE searches SET daily=? WHERE id=?", on ? 1 : 0, id),
    deleteSearch: (id) => run("DELETE FROM searches WHERE id=?", id),
    dueSearches: (before) => all("SELECT * FROM searches WHERE daily=1 AND (last_run IS NULL OR last_run<?)", before),
    markRun: (id) => run("UPDATE searches SET last_run=? WHERE id=?", Date.now(), id),

    logRun: (r) => run("INSERT INTO runs(at,query,found,fresh,rejected,cost_usd,posts_fetched,error) VALUES(?,?,?,?,?,?,?,?)",
      Date.now(), r.query, r.found ?? 0, r.fresh ?? 0, r.rejected ?? 0, r.costUsd ?? 0, r.postsFetched ?? 0, r.error ?? null),
    spentToday: () => get("SELECT COALESCE(SUM(cost_usd),0) v FROM runs WHERE at>=?", new Date().setUTCHours(0, 0, 0, 0)).v,
    stats() {
      const f = get("SELECT COUNT(*) found, COUNT(replied_at) replied, COUNT(responded_at) responded, COUNT(call_at) calls FROM leads");
      const c = get("SELECT COUNT(*) runs, COALESCE(SUM(cost_usd),0) cost FROM runs");
      return { ...f, ...c, costPerLead: f.found ? c.cost / f.found : 0, recent: all("SELECT * FROM runs ORDER BY id DESC LIMIT 20") };
    },
  };
}
