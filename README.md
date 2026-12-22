# Grok Scout

Finds founders hiring on X, checks that the links hold up, drafts a reply, and tracks what comes back.

Grok's `x_search` does the searching. This app does the parts a prompt can't.

![Grok Scout](docs/screenshot.png)

## What it does
- **Link verification.** X post IDs encode their creation time, so stale, future-dated or malformed links are rejected without trusting the model. Posts missing from Grok's citations are flagged.
- **Dedupe and history.** SQLite keyed by post ID.
- **Pipeline board.** Drag leads from saved to replied, responded and call.
- **Feedback ranking.** Ratings adjust an author's rank and become examples in the next prompt.
- **Cost control.** Per-run cost from the API's usage data, plus a daily budget.
- **Daily searches** with an optional Discord or Slack digest.
- **Security.** Password for hosted use, localhost-only without one, CSP, no `innerHTML`, CSV formula escaping.

Zero npm dependencies. Node 22.13 or newer.

```
browser → lib/app.js → lib/scout.js → lib/grok.js → xAI Responses API
                            ↓
                  lib/verify.js → lib/db.js (SQLite)
```

## Run
```bash
npm start                # demo mode: homepage at /, app at /app
cp .env.example .env     # add XAI_API_KEY for live search
npm start
npm test
```

## Deploy
**Vercel (public demo).** Import the repo and deploy, no settings needed. `api/index.js` always runs demo mode, gives each visitor a private in-memory database, and resets when the function restarts.

**Live use.** Needs a persistent disk, so use Railway, Render or Fly with the Dockerfile and a volume at `/data`. Serverless hosts would lose the database. Set `XAI_API_KEY` and `APP_PASSWORD`, and use HTTPS. For a public portfolio demo, deploy a second instance with no key (visitors share its sample data).

## Limits
- Single user.
- A valid-looking, recent link can still be wrong. Open the post before replying.
- Replies are sent by you, on X. Nothing is auto-posted.
- The daily budget is checked before a run, so one run can overshoot it.

Built by [Tanishiq Jaiswal](https://tanishhq.tech)
