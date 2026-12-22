# Grok Scout

Live startup and tech roles straight from the source, ranked for you and tracked to the offer. Free, no sign-up.

**Live:** https://grok-scout.vercel.app

![Grok Scout](docs/screenshot.png)

## Features
- Search several live sources at once, with filters for early career, remote and open to India
- Match explanation, missing-skill list and an honest message draft for each role
- Application pipeline with notes, follow-up reminders, CSV export and backups
- Insights: weekly activity, reply rate, and skills that intern and junior listings mention
- X search links, post tracking, and optional Grok search with your own key
- Command menu (Ctrl/⌘ K), shortcuts (`j` `k` `s` `x` `o` `/`), installable

## Architecture
```
Greenhouse / Ashby / Lever ┐
Hacker News                ├─ lib/sources/* → one Job shape → lib/feed.js → api/feed.js → CDN
Remotive / Remote OK / Jobicy ┘                (cache, dedupe in flight, stale on error)
                                                                         ↓
                              browser: core/ (rank, classify, store) → views/
```
- **Personal data never reaches the server.** Feeds are identical for everyone, so the CDN caches them; ranking runs in the browser.
- **Failure isolation.** Each source loads on its own, and one broken company board is skipped.
- **Untrusted input.** Every listing is normalised to text and HTTPS links; no `innerHTML`; CSP; CSV formula escaping.
- No npm dependencies. `node:test` suite, run in CI.

To add a company, add its board slug in `lib/sources/boards.js`.

## Run
```bash
npm start     # http://localhost:3000, Node 22.13+
npm test
```

## Limits
- Region and level come from listing text and can be wrong. Check the original listing.
- Data does not sync between devices.
- Grok search is tested against a mocked API.

Listings belong to their sources: company job boards, Hacker News, [Remotive](https://remotive.com), [Remote OK](https://remoteok.com) and [Jobicy](https://jobicy.com).

Built by [Tanishiq Jaiswal](https://tanishhq.tech)
