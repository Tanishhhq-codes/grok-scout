import { hn } from "./sources/hn.js";
import { remotive, remoteok, jobicy } from "./sources/aggregators.js";
import { fetchBoards } from "./sources/boards.js";

// ttl is in seconds. Aggregators ask to be polled rarely.
export const SOURCES = {
  greenhouse: { load: (f) => fetchBoards("greenhouse", f), ttl: 3600 },
  ashby: { load: (f) => fetchBoards("ashby", f), ttl: 3600 },
  lever: { load: (f) => fetchBoards("lever", f), ttl: 3600 },
  hn: { load: hn, ttl: 3600 },
  remotive: { load: remotive, ttl: 21600 },
  remoteok: { load: remoteok, ttl: 10800 },
  jobicy: { load: jobicy, ttl: 10800 },
};

const MAX_AGE = 120 * 86_400_000;

export function createFeed({ fetchImpl = fetch, now = Date.now, sources = SOURCES } = {}) {
  const cache = new Map(), inflight = new Map();
  return async function feed(name) {
    const source = sources[name];
    const hit = cache.get(name);
    if (hit && now() - hit.at < source.ttl * 1000) return hit;
    if (!inflight.has(name)) {
      inflight.set(name, source.load(fetchImpl)
        .then((rows) => {
          const jobs = rows.filter((j) => j && now() - j.postedAt < MAX_AGE && j.postedAt < now() + 86_400_000)
            .sort((a, b) => b.postedAt - a.postedAt).slice(0, 1800);
          const fresh = { at: now(), jobs, stale: false };
          cache.set(name, fresh);
          return fresh;
        })
        .finally(() => inflight.delete(name)));
    }
    try {
      return await inflight.get(name);
    } catch (err) {
      if (hit) return { ...hit, stale: true }; // old data beats no data
      throw err;
    }
  };
}
