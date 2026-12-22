export const SOURCE_NAMES = { greenhouse: "Company board", ashby: "Company board", lever: "Company board", hn: "Hacker News", remotive: "Remotive", remoteok: "Remote OK", jobicy: "Jobicy", x: "X", grok: "Grok" };
export const FEEDS = ["greenhouse", "ashby", "lever", "hn", "remotive", "remoteok", "jobicy"];

export const feed = { jobs: [], pending: 0, failed: [] };
const bySource = new Map();

/** Loads every source in parallel and reports after each one, so results appear as they arrive. */
export async function loadFeeds(onProgress) {
  feed.pending = FEEDS.length;
  feed.failed = [];
  await Promise.all(FEEDS.map(async (name) => {
    try {
      const res = await fetch(`/api/feed?source=${name}`);
      if (!res.ok) throw new Error(res.status);
      bySource.set(name, (await res.json()).jobs);
      feed.jobs = [...bySource.values()].flat();
    } catch {
      feed.failed.push(name);
    }
    feed.pending--;
    onProgress();
  }));
}
