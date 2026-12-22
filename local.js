// Local server that mirrors the Vercel routing: static files from public/, functions from api/.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import search from "./api/search.js";
import health from "./api/health.js";

const TYPES = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", woff2: "font/woff2", txt: "text/plain" };
const headers = Object.fromEntries(JSON.parse(readFileSync(new URL("vercel.json", import.meta.url))).headers[0].headers.map((h) => [h.key, h.value]));

export const server = createServer(async (req, res) => {
  const path = req.url.split("?")[0];
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  if (path === "/api/search") return search(req, res);
  if (path === "/api/health") return health(req, res);
  let file = path === "/" ? "index.html" : path.slice(1);
  if (!file.includes(".")) file += ".html";
  const type = TYPES[file.split(".").pop()];
  try {
    if (!/^[\w-]+\.\w+$/.test(file) || !type) throw new Error("not found");
    const body = await readFile(new URL(`public/${file}`, import.meta.url));
    res.writeHead(200, { "content-type": type }).end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
  }
});

if (import.meta.main ?? process.argv[1]?.endsWith("local.js")) {
  const port = process.env.PORT || 3000;
  server.listen(port, () => console.log(`Grok Scout on http://localhost:${port}`));
}
