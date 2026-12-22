import { emptyState, restore, addLeads, move as moveLead, ranked, stats, toCsv, xSearchUrl, leadFromXLink } from "./store.js";

const $view = document.getElementById("view");
const $rail = document.getElementById("rail");
const $toast = document.getElementById("toast");
const ui = { query: "full-stack intern remote", days: 60, source: "hn", tab: "board", running: false, note: "", error: false, shown: 10 };
const STORE = "grok-scout:v1";
const storage = (area, key, value) => {
  try {
    if (value === undefined) return window[area].getItem(key);
    window[area].setItem(key, value);
  } catch { return value === undefined ? null : false; }
  return true;
};
let state = emptyState();
try { state = restore(JSON.parse(storage("localStorage", STORE))); } catch { /* start fresh */ }
// The key stays in this tab only and is gone when the tab closes.
let xaiKey = storage("sessionStorage", "xai-key") || "";

function save() {
  if (storage("localStorage", STORE, JSON.stringify(state)) === false) toast("This browser is not saving data. Export a backup before closing.");
}
const changed = async (msg) => { save(); await render(); if (msg) toast(msg); };

// Every string goes through textContent, so model output can never inject HTML.
function h(tag, props = {}, ...kids) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids.flat().filter((k) => k !== null && k !== false && k !== undefined));
  return el;
}

function svg(tag, attrs, ...kids) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}
const ring = (score) => svg("svg", { class: "ring" + (score >= 75 ? " high" : ""), viewBox: "0 0 40 40", role: "img", "aria-label": `Fit ${score} out of 100` },
  svg("circle", { cx: 20, cy: 20, r: 17 }),
  svg("circle", { cx: 20, cy: 20, r: 17, pathLength: 100, "stroke-dasharray": `${score} 100`, transform: "rotate(-90 20 20)" }),
  svg("text", { x: 20, y: 24.5 }, String(score)));
function avatar(handle) {
  const el = h("div", { className: "avatar", ariaHidden: "true" }, handle[0]);
  const hue = [...handle].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
  el.style.background = `linear-gradient(135deg, hsl(${hue} 70% 42%), hsl(${(hue + 50) % 360} 70% 22%))`;
  return el;
}
const ICONS = {
  scout: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 5 5",
  pipeline: "M4 4h4v16H4zM10 4h4v11h-4zM16 4h4v7h-4z",
  stats: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  profile: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9c1-5 15-5 16 0",
};
document.querySelectorAll("nav a[href^='#']").forEach((a) =>
  a.prepend(svg("svg", { class: "icon", viewBox: "0 0 24 24", "aria-hidden": "true" }, svg("path", { d: ICONS[a.hash.slice(1)] }))));

let toastTimer;
function toast(msg) {
  $toast.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($toast.textContent = ""), 3000);
}
const attempt = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); } };
const btn = (label, onclick, props = {}) => h("button", { type: "button", onclick: attempt(onclick), ...props }, label);
const money = (n) => "$" + n.toFixed(n < 1 ? 3 : 2);
const ago = (ms) => {
  const hours = Math.max(0, Math.round((Date.now() - ms) / 3_600_000));
  return hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`;
};
const empty = (title, text) => h("div", { className: "empty" }, h("h2", {}, title), h("p", {}, text));

const SOURCES = { hn: "Hacker News", x: "X" };
const link = (href, label, className = "button") => h("a", { className, href, target: "_blank", rel: "noreferrer" }, label);

function post(l) {
  const max = l.source === "x" ? 280 : 600;
  const count = h("div", { className: "count" }, `${l.draft.length}/${max}`);
  const draft = h("textarea", { className: "draft", rows: 3, maxLength: max, value: l.draft, ariaLabel: `Reply to ${l.name}` });
  draft.oninput = () => { count.textContent = `${draft.value.length}/${max}`; l.draft = draft.value; save(); };
  const act = (status, label) => btn(label, () => { moveLead(l, status); return changed(`Moved to ${status}`); });
  const rate = (value, label) => btn(label, () => { l.rating = l.rating === value ? 0 : value; return changed("Rating saved"); }, { ariaPressed: String(l.rating === value) });

  const actions = [];
  if (l.source === "x") {
    const reply = link("#", "Reply on X", "button primary");
    reply.onclick = () => (reply.href = `https://x.com/intent/post?in_reply_to=${encodeURIComponent(l.id)}&text=${encodeURIComponent(draft.value)}`);
    actions.push(reply);
  } else if (l.email) {
    const mail = link("#", "Email", "button primary");
    mail.onclick = () => (mail.href = `mailto:${l.email}?subject=${encodeURIComponent("Your hiring post on Hacker News")}&body=${encodeURIComponent(draft.value)}`);
    actions.push(mail);
  }
  if (l.applyUrl) actions.push(link(l.applyUrl, "Apply link"));

  const next = {
    new: [act("saved", "Save"), act("replied", "Mark replied"), act("skipped", "Skip")],
    saved: [act("replied", "Mark replied"), act("skipped", "Skip")],
    replied: [act("responded", "They responded"), act("saved", "Undo")],
    responded: [act("call", "Got a call"), act("replied", "Back")],
    call: [act("responded", "Back")],
    skipped: [act("new", "Restore")],
  }[l.status];

  return h("article", { className: "post" },
    avatar(l.handle),
    h("div", {},
      ring(l.rank),
      h("h2", {}, l.name || l.handle),
      h("div", { className: "meta" }, `${SOURCES[l.source]}, ${l.handle}, ${ago(l.postedAt)} ago. `,
        link(l.url, "View post", ""),
        l.cited ? "" : ". Not in Grok's citations, open it to check"),
      h("p", {}, l.summary),
      h("p", { className: "meta" }, l.whyFit),
      draft, count,
      h("div", { className: "row" }, actions,
        btn("Copy", async () => { await navigator.clipboard.writeText(draft.value); toast("Reply copied"); }),
        next,
        h("span", { className: "push row" }, rate(1, "Good fit"), rate(-1, "Bad fit")))));
}

const MODES = { hn: "Hacker News", x: "X search", grok: "Grok AI" };
const HELP = {
  hn: "Free. Real posts from the monthly Who is hiring threads, ranked by your keywords and profile.",
  x: "Free. Opens a ready-made search on X. Paste any good post below to track it. You need an X login.",
  grok: "Uses your own xAI API key, and xAI bills you for each search. Set a spending limit on the key.",
};
const WINDOWS = { hn: [7, 30, 60], x: [3, 7, 14, 30], grok: [3, 7, 14, 30] };

function setSource(source, days) {
  ui.source = source;
  ui.days = WINDOWS[source].includes(days) ? days : { hn: 60, x: 7, grok: 7 }[source];
  ui.note = "";
  return render();
}

function scoutView() {
  const query = h("input", { className: "query", value: ui.query, maxLength: 200, required: true, ariaLabel: "What are you looking for?", placeholder: "What are you looking for?", oninput: () => (ui.query = query.value) });
  const days = h("select", { ariaLabel: "Time window", onchange: () => (ui.days = Number(days.value)) },
    WINDOWS[ui.source].map((d) => h("option", { value: d, selected: d === ui.days }, `Last ${d} days`)));
  const key = h("input", { type: "password", className: "key", value: xaiKey, autocomplete: "off", placeholder: "Your xAI key (console.x.ai)", ariaLabel: "Your xAI API key",
    oninput: () => { xaiKey = key.value.trim(); storage("sessionStorage", "xai-key", xaiKey); } });

  const form = h("form", { className: "block" }, query,
    ui.source === "grok" && key,
    h("div", { className: "row" }, days,
      btn("Save search", () => {
        const same = (q) => q.query === ui.query && q.source === ui.source;
        state.searches = [{ query: ui.query, source: ui.source, days: ui.days }, ...state.searches.filter((q) => !same(q))].slice(0, 20);
        return changed("Search saved");
      }),
      ui.source === "x"
        ? h("button", { className: "primary push" }, "Open search on X")
        : h("button", { className: "primary push", disabled: ui.running }, ui.running ? "Searching…" : "Scout")),
    h("p", { className: "meta help" }, HELP[ui.source], ui.source === "grok" ? " The key stays in this tab and is sent only to run your search." : ""));
  form.onsubmit = (e) => {
    e.preventDefault();
    if (ui.source === "x") window.open(xSearchUrl(ui.query, ui.days), "_blank", "noreferrer");
    else run();
  };

  const paste = h("input", { type: "url", className: "key", placeholder: "Paste an X post link to track it", ariaLabel: "X post link" });
  const pasteForm = h("form", { className: "block row" }, paste, h("button", {}, "Add to pipeline"));
  pasteForm.onsubmit = attempt(async (e) => {
    e.preventDefault();
    const lead = leadFromXLink(paste.value);
    if (!lead) throw new Error("Paste a full x.com post link from the last 60 days.");
    if (!addLeads(state, [lead])) throw new Error("That post is already tracked.");
    await changed("Added to Saved");
  });

  const saved = state.searches.map((q, i) => h("div", { className: "block row" },
    btn(q.query, () => { ui.query = q.query; return setSource(q.source in MODES ? q.source : "hn", q.days); }),
    h("span", { className: "meta" }, `${MODES[q.source] || "Hacker News"}, ${q.days} days`),
    btn("Delete", () => { state.searches.splice(i, 1); return changed(); }, { className: "push" })));

  const leads = ranked(state.leads).filter((l) => l.status === "new");
  return [
    h("div", { className: "tabs" }, Object.entries(MODES).map(([id, label]) => btn(label, () => setSource(id), { ariaPressed: String(ui.source === id) }))),
    form, ui.source === "x" && pasteForm, saved,
    ui.note && h("p", { className: "block " + (ui.error ? "error" : "meta"), role: "status" }, ui.note),
    ui.running && h("div", { className: "scan", ariaHidden: "true" }, [1, 2, 3].map(() => h("div", { className: "ghost" }, h("i"), h("i"), h("i")))),
    leads.slice(0, ui.shown).map(post),
    leads.length > ui.shown && h("div", { className: "block row" }, btn(`Show more (${leads.length - ui.shown} left)`, () => { ui.shown += 10; return render(); })),
    !leads.length && !ui.running && empty("No new posts", "Run a search. Posts you have saved, answered or skipped stay out of this list."),
  ];
}

async function run() {
  if (ui.running) return;
  const { source, query, days } = ui;
  Object.assign(ui, { running: true, error: false, shown: 10, note: source === "grok" ? "Grok is searching X. This can take a few minutes." : "Reading this month's hiring threads…" });
  await render();
  try {
    const liked = state.leads.filter((l) => l.rating === 1).slice(-5).map((l) => l.summary);
    const disliked = state.leads.filter((l) => l.rating === -1).slice(-5).map((l) => l.summary);
    const res = await fetch("/api/search", {
      method: "POST",
      headers: { "content-type": "application/json", ...(source === "grok" && xaiKey ? { "x-xai-key": xaiKey } : {}) },
      body: JSON.stringify({ source, query, days, profile: state.profile, liked, disliked }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Search failed. Try again shortly.");
    const fresh = addLeads(state, data.leads);
    state.runs = [{ at: Date.now(), query, source, found: data.leads.length, fresh, costUsd: data.costUsd || 0 }, ...state.runs].slice(0, 30);
    save();
    ui.note = data.leads.length
      ? `${fresh} new, ${data.leads.length - fresh} already seen${data.rejected ? `, ${data.rejected} rejected by link checks` : ""}.${data.costUsd ? ` Cost ${money(data.costUsd)}.` : ""}`
      : "No matches. Try fewer keywords or a longer window.";
  } catch (e) {
    Object.assign(ui, { error: true, note: e.message });
  }
  ui.running = false;
  await render();
}

const COLUMNS = { saved: "Saved", replied: "Replied", responded: "Responded", call: "Call" };
let dragged = null;

function openLead(l) {
  const dialog = h("dialog", { ariaLabel: `Lead from ${l.name}` });
  dialog.append(post(l), h("div", { className: "block row" }, btn("Close", () => dialog.close(), { className: "push" })));
  // buttons that move or rate the lead re-render the board, so close first
  dialog.addEventListener("click", (e) => { if (e.target === dialog || (e.target.closest("button") && e.target.textContent !== "Copy")) dialog.close(); }, true);
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

function chip(l) {
  const el = h("button", { type: "button", className: "lead", draggable: true, onclick: () => openLead(l) },
    avatar(l.handle), h("span", {}, h("b", {}, l.name || l.handle), h("span", { className: "meta" }, SOURCES[l.source])), ring(l.rank));
  el.ondragstart = (e) => { dragged = l.id; e.dataTransfer.setData("text/plain", l.id); };
  el.ondragend = () => (dragged = null);
  return el;
}

function pipelineView() {
  const leads = ranked(state.leads);
  const column = ([status, label]) => {
    const list = leads.filter((l) => l.status === status);
    const el = h("section", { className: "column" }, h("h2", {}, label, h("span", { className: "meta" }, ` ${list.length}`)),
      list.length ? list.map(chip) : h("p", { className: "meta drop" }, "Drop a lead here"));
    el.ondragover = (e) => { if (dragged) { e.preventDefault(); el.classList.add("over"); } };
    el.ondragleave = (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove("over"); };
    el.ondrop = attempt(async (e) => {
      e.preventDefault();
      const lead = state.leads.find((l) => l.id === dragged);
      if (!lead) return;
      moveLead(lead, status);
      await changed(`Moved to ${label.toLowerCase()}`);
    });
    return el;
  };
  const skipped = leads.filter((l) => l.status === "skipped");
  return [
    h("div", { className: "tabs" }, [["board", "Board"], ["skipped", `Skipped ${skipped.length}`]].map(([id, label]) =>
      btn(label, async () => { ui.tab = id; await render(); }, { ariaPressed: String(ui.tab === id) }))),
    ui.tab === "skipped"
      ? (skipped.length ? skipped.map(post) : empty("Nothing skipped", "Posts you skip land here, so you can bring them back."))
      : h("div", { className: "board" }, Object.entries(COLUMNS).map(column)),
    h("div", { className: "block row" }, btn("Export CSV", () => download("grok-scout.csv", toCsv(leads), "text/csv"))),
  ];
}

function download(name, text, type) {
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function statsView() {
  const s = stats(state);
  const tile = (label, value) => h("div", {}, h("b", {}, value), h("span", { className: "meta" }, label));
  return [
    h("div", { className: "tiles" },
      tile("Posts found", s.found), tile("Replies sent", s.replied), tile("Responses", s.responded),
      tile("Calls", s.calls), tile("Response rate", s.replied ? Math.round((100 * s.responded) / s.replied) + "%" : "n/a"), tile("Spent on Grok", money(s.cost))),
    state.runs.length ? state.runs.map((r) => h("div", { className: "block" }, h("h2", {}, r.query),
      h("p", { className: "meta" }, `${MODES[r.source]}: ${r.fresh} new of ${r.found}${r.costUsd ? `, ${money(r.costUsd)}` : ""}. ${new Date(r.at).toLocaleString()}`)))
      : empty("No searches yet", "Your search history and results appear here."),
  ];
}

function profileView() {
  const text = h("textarea", { rows: 7, maxLength: 800, value: state.profile, placeholder: "Your skills, what you have shipped, the role you want. Only write what you can defend in an interview.", ariaLabel: "Your profile" });
  const file = h("input", { type: "file", accept: "application/json", ariaLabel: "Backup file" });
  file.onchange = attempt(async () => {
    const data = JSON.parse(await file.files[0].text());
    if (data?.version !== 1) throw new Error("That is not a Grok Scout backup.");
    state = restore(data);
    await changed("Backup restored");
  });
  return [
    h("div", { className: "block" },
      h("p", { className: "meta" }, "Used to rank posts and write drafts."), text,
      h("div", { className: "row" }, btn("Save profile", () => { state.profile = text.value; return changed("Profile saved"); }, { className: "primary push" }))),
    h("div", { className: "block" }, h("h2", {}, "Your data"),
      h("p", { className: "meta" }, "No account needed. Everything is stored in this browser. A search sends your query and profile to this site's server, and to xAI if you use Grok."),
      h("div", { className: "row" }, btn("Download backup", () => download("grok-scout-backup.json", JSON.stringify(state), "application/json")),
        btn("Delete all data", () => { if (!confirm("Delete your profile, leads and history from this browser?")) return; state = emptyState(); return changed("Data deleted"); })),
      h("p", { className: "meta help" }, "Restore a backup (replaces what is here): ", file)),
  ];
}

function rail() {
  const s = stats(state);
  const bar = (label, value, max) => h("div", { className: "bar" }, h("div", {}, h("span", {}, label), h("b", {}, value)), h("progress", { max: max || 1, value: max ? value : 0, ariaLabel: label }));
  $rail.replaceChildren(h("div", { className: "panel" },
    h("h2", {}, "Your funnel"),
    bar("Found", s.found, s.found), bar("Replied", s.replied, s.found), bar("Responded", s.responded, s.found), bar("Calls", s.calls, s.found),
    h("p", { className: "meta bar" }, "Saved in this browser.")));
}

const views = { scout: scoutView, pipeline: pipelineView, stats: statsView, profile: profileView };
let version = 0;
async function render() {
  const name = location.hash.slice(1) in views ? location.hash.slice(1) : "scout";
  const mine = ++version;
  const content = await views[name]();
  if (mine !== version) return; // a newer render has started
  document.getElementById("title").textContent = name[0].toUpperCase() + name.slice(1);
  document.querySelectorAll("nav a").forEach((a) => a.toggleAttribute("aria-current", a.hash === "#" + name));
  document.body.dataset.view = name;
  $view.replaceChildren(...content.flat().filter(Boolean));
  rail();
}
addEventListener("keydown", (e) => {
  if (e.key !== "/" || e.target.closest("input, textarea, dialog")) return;
  e.preventDefault();
  document.querySelector(".query")?.focus();
});
addEventListener("hashchange", attempt(render));
// keep a second open tab from overwriting newer data
addEventListener("storage", (e) => {
  if (e.key !== STORE || !e.newValue) return;
  try { state = restore(JSON.parse(e.newValue)); } catch { return; }
  attempt(render)();
});
attempt(render)();
