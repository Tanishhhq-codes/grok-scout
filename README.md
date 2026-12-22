# Grok Scout

Find founder hiring posts, draft a reply and track what comes back. Free, no sign-up.

**Live:** https://grok-scout.vercel.app

![Grok Scout](docs/screenshot.png)

## Sources
| Mode | Cost | How |
|---|---|---|
| Hacker News | Free | Monthly "Who is hiring" threads, ranked by transparent keyword scoring |
| X search | Free | Builds a search to open on X; paste good posts to track them |
| Grok AI | Your xAI key | Live `x_search` with link verification |

## Engineering notes
- **Stateless API** on serverless functions; user data stays in the browser, with backup and restore.
- **Bring your own key.** Held in the tab's session storage, forwarded per request, never stored or logged. Upstream error bodies are not echoed.
- **Link verification.** X post IDs encode creation time, so stale or malformed links are rejected without trusting the model.
- **Safety.** CSP, no `innerHTML`, validated input and backups, CSV formula escaping, per-IP rate limit.
- **No npm dependencies.** Tests with `node:test`, run in CI.

```
browser (public/) → api/search.js → lib/hn.js + lib/rank.js   → Hacker News
      ↓                           └ lib/grok.js + lib/verify.js → xAI
 localStorage
```

## Run
```bash
npm start     # http://localhost:3000, Node 22.13+
npm test
```

## Limits
- Data does not sync between devices (no accounts yet).
- The rate limit is per server instance, so it is best effort.
- HN posts are mostly experienced roles; intern matches are fewer.
- Grok mode is tested against a mocked API.

Built by [Tanishiq Jaiswal](https://tanishhq.tech)
