// Hero: a timeline of noise, swept by a beam that picks out the hiring posts.
const canvas = document.getElementById("field");
const ctx = canvas.getContext("2d");
const NOISE = ["gm", "ship it", "hot take:", "new logo!", "a thread", "lol", "wen launch", "day 41 of building", "this.", "unpopular opinion", "coffee first", "we're so back"];
const SIGNAL = ["we're hiring interns", "looking for a full-stack dev", "DMs open for builders", "need a Rust engineer", "join our 2-person team", "hiring, remote ok"];
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
let posts = [], w = 0, hgt = 0;

function layout() {
  const dpr = devicePixelRatio || 1;
  w = canvas.clientWidth; hgt = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = hgt * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cols = Math.max(2, Math.floor(w / 220)), rows = Math.floor(hgt / 58);
  posts = [];
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const hit = (c * 7 + r * 3) % 9 === 0;
    const list = hit ? SIGNAL : NOISE;
    posts.push({ x: (c + 0.1 + Math.random() * 0.3) * (w / cols), y: (r + 0.7) * (hgt / rows), hit, text: list[(c * 5 + r) % list.length] });
  }
}

function draw(t) {
  const beam = still ? w * 0.82 : ((t / 7000) % 1.3) * w;
  ctx.clearRect(0, 0, w, hgt);
  const glow = ctx.createLinearGradient(beam - 180, 0, beam, 0);
  glow.addColorStop(0, "rgba(76,180,255,0)");
  glow.addColorStop(1, "rgba(76,180,255,.13)");
  ctx.fillStyle = glow;
  ctx.fillRect(beam - 180, 0, 180, hgt);
  ctx.font = "14px Geist, system-ui, sans-serif";
  for (const p of posts) {
    const since = beam - p.x;
    const heat = since > 0 ? Math.max(0, 1 - since / (w * 0.45)) : 0;
    ctx.fillStyle = p.hit && heat ? `rgba(47,209,154,${0.2 + heat * 0.8})` : `rgba(236,238,240,${0.1 + heat * 0.12})`;
    ctx.fillText(p.text, p.x, p.y);
    if (p.hit && heat) { ctx.beginPath(); ctx.arc(p.x - 11, p.y - 5, 3, 0, 7); ctx.fill(); }
  }
  if (!still) requestAnimationFrame(draw);
}
addEventListener("resize", () => { layout(); if (still) draw(0); });
layout();
requestAnimationFrame(draw);

// Decoder: the same snowflake arithmetic the server uses in lib/verify.js.
const input = document.getElementById("link");
const out = document.getElementById("decoded");
function decode() {
  const id = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/[\w/]+\/status\/(\d{15,20})/i.exec(input.value.trim())?.[1];
  if (!id) return out.replaceChildren(input.value ? "That is not an X post link. It should contain /status/ and a long number." : "Waiting for a link.");
  const at = Number((BigInt(id) >> 22n) + 1288834974657n);
  const days = (Date.now() - at) / 86_400_000;
  if (days < 0 || !Number.isFinite(new Date(at).getTime())) return out.replaceChildren("That ID points to the future, so Scout would reject it.");
  const verdict = document.createElement("b");
  verdict.textContent = days > 8 ? "Too old" : "Fresh";
  verdict.className = days > 8 ? "old" : "";
  const age = days < 1 ? `${Math.round(days * 24)} hours` : `${Math.round(days)} days`;
  out.replaceChildren(verdict, `Posted ${new Date(at).toLocaleString()}, ${age} ago. ${days > 8 ? "A 7-day search would drop it." : "A 7-day search would keep it."}`);
}
input.addEventListener("input", decode);
document.getElementById("decoder").addEventListener("submit", (e) => e.preventDefault());
document.getElementById("sample").onclick = () => {
  input.value = `https://x.com/example/status/${(BigInt(Date.now() - 7_200_000) - 1288834974657n) << 22n}`;
  decode();
};

// Real listings, so visitors can see it works before opening the app.
const list = document.getElementById("roles");
const count = document.getElementById("count");
const pool = new Map();
const node = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });

function show() {
  const all = [...pool.values()].flat();
  const early = all.filter((j) => j.level === "early");
  count.textContent = `${all.length.toLocaleString()} tech listings loaded, ${early.length} for interns and juniors.`;
  const picks = [], companies = new Set();
  for (const j of early.filter((j) => j.region !== "elsewhere").sort((a, b) => b.postedAt - a.postedAt)) {
    if (picks.length < 6 && !companies.has(j.company)) { picks.push(j); companies.add(j.company); }
  }
  list.replaceChildren(...picks.map((j) => {
    const link = Object.assign(document.createElement("a"), { href: j.url, target: "_blank", rel: "noopener" });
    const main = document.createElement("div");
    main.append(node("b", j.title), node("span", `${j.company}${j.location ? `, ${j.location}` : ""}. Via ${new URL(j.url).hostname.replace("www.", "")}`));
    link.append(main, node("em", `${Math.max(1, Math.round((Date.now() - j.postedAt) / 86_400_000))}d ago`));
    const item = document.createElement("li");
    item.append(link);
    return item;
  }));
}

Promise.allSettled(["greenhouse", "ashby", "lever", "hn", "jobicy", "remoteok", "remotive"].map(async (source) => {
  const res = await fetch(`/api/feed?source=${source}`);
  if (!res.ok) return;
  pool.set(source, (await res.json()).jobs);
  show();
})).then(() => { if (!pool.size) count.textContent = "Listings could not be loaded right now. The app will retry."; });
