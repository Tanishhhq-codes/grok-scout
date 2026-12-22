import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "./lib/app.js";
import { openDb } from "./lib/db.js";
import { createScout } from "./lib/scout.js";

if (existsSync(".env")) process.loadEnvFile();
const env = process.env;
const config = {
  apiKey: env.XAI_API_KEY,
  demo: !env.XAI_API_KEY,
  model: env.GROK_MODEL || "grok-4.7",
  baseUrl: env.XAI_BASE_URL || "https://api.grok.com/v1",
  password: env.APP_PASSWORD,
  budget: Number(env.DAILY_BUDGET_USD ?? 1) || 0,
};
config.localOnly = !config.demo && !config.password;

const dir = env.DATA_DIR || "data";
mkdirSync(dir, { recursive: true });
// Separate files so sample posts never leak into your real numbers.
const db = openDb(join(dir, config.demo ? "demo.db" : "scout.db"));
const scout = createScout({ db, config });

async function runDaily() {
  for (const s of db.dueSearches(Date.now() - 86_400_000)) {
    try {
      const out = await scout(s);
      db.markRun(s.id);
      if (out.fresh && env.DIGEST_WEBHOOK_URL) {
        const top = db.leads().filter((l) => out.freshIds.includes(l.post_id)).slice(0, 5);
        const text = `Grok Scout: ${out.fresh} new for "${s.query}"\n${top.map((l) => `${l.rank} @${l.handle} ${l.url}`).join("\n")}`.slice(0, 1900);
        const r = await fetch(env.DIGEST_WEBHOOK_URL, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ content: text, text }), // Discord reads content, Slack reads text
        });
        if (!r.ok) console.error(`digest webhook returned ${r.status}`);
      }
    } catch (err) {
      // wait a day before retrying a real failure, so a bad key can't burn budget in a loop
      if (err.status !== 409) db.markRun(s.id);
      console.error(`daily search "${s.query}": ${err.message}`);
    }
  }
}

const port = env.PORT || 3000;
createApp({ db, config, scout }).listen(port, config.localOnly ? "127.0.0.1" : "0.0.0.0", () => {
  console.log(`Grok Scout on http://localhost:${port} (${config.demo ? "demo mode" : config.model})`);
  if (!config.demo) { runDaily(); setInterval(runDaily, 600_000); }
});
