import { createFeed, SOURCES } from "../lib/feed.js";
import { send } from "../lib/http.js";

export function createHandler(feed = createFeed()) {
  return async (req, res) => {
    if (req.method !== "GET") return send(res, 405, { error: "Use GET." });
    const name = new URL(req.url, "http://local").searchParams.get("source");
    if (!Object.hasOwn(SOURCES, name)) return send(res, 400, { error: "Unknown source." });
    try {
      const { at, jobs, stale } = await feed(name);
      // The CDN serves this to everyone, so upstreams are hit about once per ttl, not once per visitor.
      const ttl = stale ? 60 : SOURCES[name].ttl;
      send(res, 200, { source: name, updatedAt: at, stale, jobs }, { "cache-control": `public, max-age=300, s-maxage=${ttl}, stale-while-revalidate=86400` });
    } catch (err) {
      console.error(`feed ${name}:`, err.message);
      send(res, 502, { error: "This source is not responding right now." });
    }
  };
}

export const config = { maxDuration: 60 };
export default createHandler();
