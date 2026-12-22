const $view = document.getElementById("view");
const $rail = document.getElementById("rail");
const $toast = document.getElementById("toast");
const ui = { query: "full-stack intern remote startup", days: 7, tab: "board", running: false, note: "", error: false };
let state;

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

async function api(path, method = "GET", body) {
  const res = await fetch("/api" + path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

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

function post(l) {
  const count = h("div", { className: "count" }, `${l.draft.length}/280`);
  const draft = h("textarea", { className: "draft", rows: 3, maxLength: 280, value: l.draft, ariaLabel: `Reply to @${l.handle}` });
  draft.oninput = () => (count.textContent = `${draft.value.length}/280`);
  draft.onchange = attempt(async () => { l.draft = draft.value; await api(`/leads/${l.post_id}`, "PATCH", { draft: draft.value }); });
  const update = async (change, msg) => { await api(`/leads/${l.post_id}`, "PATCH", change); toast(msg); await refresh(); };
  const move = (status, label) => btn(label, () => update({ status }, `Moved to ${status}`));
  const rate = (value, label) => btn(label, () => update({ rating: l.rating === value ? 0 : value }, "Rating saved"), { ariaPressed: String(l.rating === value) });
  const reply = h("a", { className: "button primary", target: "_blank", rel: "noreferrer", href: "#" }, "Reply on X");
  reply.onclick = () => (reply.href = `https://x.com/intent/post?in_reply_to=${l.post_id}&text=${encodeURIComponent(draft.value)}`);

  const next = {
    new: [move("saved", "Save"), move("replied", "Mark replied"), move("skipped", "Skip")],
    saved: [move("replied", "Mark replied"), move("skipped", "Skip")],
    replied: [move("responded", "They responded"), move("saved", "Undo")],
    responded: [move("call", "Got a call"), move("replied", "Back")],
    call: [move("responded", "Back")],
    skipped: [move("new", "Restore")],
  }[l.status];

  return h("article", { className: "post" },
    avatar(l.handle),
    h("div", {},
      ring(l.rank),
      h("h2", {}, l.name),
      h("div", { className: "meta" }, `@${l.handle}, ${ago(l.posted_at)} ago. `,
        state.demo ? "Sample post" : h("a", { href: l.url, target: "_blank", rel: "noreferrer" }, "View post"),
        !state.demo && !l.cited ? ". Not in Grok's citations, open it to check" : ""),
      h("p", {}, l.summary),
      h("p", { className: "meta" }, l.why_fit),
      draft, count,
      h("div", { className: "row" },
        state.demo ? null : reply,
        btn("Copy", async () => { await navigator.clipboard.writeText(draft.value); toast("Reply copied"); }),
        next,
        h("span", { className: "push row" }, rate(1, "Good fit"), rate(-1, "Bad fit")))));
}

async function scoutView() {
  const query = h("input", { className: "query", value: ui.query, maxLength: 200, required: true, ariaLabel: "What are you looking for?", placeholder: "What are you looking for?", oninput: () => (ui.query = query.value) });
  const days = h("select", { ariaLabel: "Time window", onchange: () => (ui.days = Number(days.value)) },
    [3, 7, 14, 30].map((d) => h("option", { value: d, selected: d === ui.days }, `Last ${d} days`)));
  const form = h("form", { className: "block" }, query,
    h("div", { className: "row" }, days,
      btn("Save search", async () => { await api("/searches", "POST", ui); await refresh(); toast("Search saved"); }),
      h("button", { className: "primary push", disabled: ui.running }, ui.running ? "Searching X…" : "Scout")));
  form.onsubmit = (e) => { e.preventDefault(); run(); };

  const saved = state.searches.map((s) => h("div", { className: "block row" },
    btn(s.query, async () => { ui.query = s.query; ui.days = s.days; await render(); }),
    h("span", { className: "meta" }, `${s.days} days`),
    h("label", { className: "push meta" }, h("input", { type: "checkbox", checked: !!s.daily, disabled: state.demo, onchange: attempt(async (e) => { await api(`/searches/${s.id}`, "PATCH", { daily: e.target.checked }); await refresh(); }) }), " Daily"),
    btn("Delete", async () => { await api(`/searches/${s.id}`, "DELETE"); await refresh(); })));

  const { leads } = await api("/leads?status=new");
  return [form, saved,
    ui.note && h("p", { className: "block " + (ui.error ? "error" : "meta") }, ui.note),
    ui.running && h("div", { className: "scan", ariaHidden: "true" }, [1, 2, 3].map(() => h("div", { className: "ghost" }, h("i"), h("i"), h("i")))),
    leads.length ? leads.map(post) : !ui.running && empty("No new posts", "Run a search. Posts you have already saved, answered or skipped stay out of this list.")];
}

async function run() {
  if (ui.running) return;
  Object.assign(ui, { running: true, error: false, note: "Grok is searching X. This can take a minute or two." });
  await render();
  try {
    const r = await api("/scout", "POST", { query: ui.query, days: ui.days });
    ui.note = `${r.fresh} new, ${r.found - r.fresh} already seen, ${r.rejected} rejected by link checks. Cost ${money(r.costUsd)}.`;
  } catch (e) {
    Object.assign(ui, { error: true, note: e.message });
  }
  ui.running = false;
  await refresh();
}

const COLUMNS = { saved: "Saved", replied: "Replied", responded: "Responded", call: "Call" };
let dragged = null;

function openLead(l) {
  const dialog = h("dialog", { ariaLabel: `Lead from @${l.handle}` });
  dialog.append(post(l), h("div", { className: "block row" }, btn("Close", () => dialog.close(), { className: "push" })));
  // buttons that move or rate the lead re-render the board, so close first
  dialog.addEventListener("click", (e) => { if (e.target === dialog || (e.target.closest("button") && e.target.textContent !== "Copy")) dialog.close(); });
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

function chip(l) {
  const el = h("button", { type: "button", className: "lead", draggable: true, onclick: () => openLead(l) },
    avatar(l.handle), h("span", {}, h("b", {}, l.name), h("span", { className: "meta" }, `@${l.handle}`)), ring(l.rank));
  el.ondragstart = (e) => { dragged = l.post_id; e.dataTransfer.setData("text/plain", l.post_id); };
  el.ondragend = () => (dragged = null);
  return el;
}

async function pipelineView() {
  const { leads } = await api("/leads");
  const column = ([status, label]) => {
    const list = leads.filter((l) => l.status === status);
    const el = h("section", { className: "column" }, h("h2", {}, label, h("span", { className: "meta" }, ` ${list.length}`)),
      list.length ? list.map(chip) : h("p", { className: "meta drop" }, "Drop a lead here"));
    el.ondragover = (e) => { if (dragged) { e.preventDefault(); el.classList.add("over"); } };
    el.ondragleave = (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove("over"); };
    el.ondrop = attempt(async (e) => {
      e.preventDefault();
      await api(`/leads/${dragged}`, "PATCH", { status });
      toast(`Moved to ${label.toLowerCase()}`);
      await refresh();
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
    h("p", { className: "block" }, h("a", { href: "/api/export.csv" }, "Export everything as CSV")),
  ];
}

function statsView() {
  const s = state.stats;
  const tile = (label, value) => h("div", {}, h("b", {}, value), h("span", { className: "meta" }, label));
  return [
    h("div", { className: "tiles" },
      tile("Posts found", s.found), tile("Replies sent", s.replied), tile("Responses", s.responded),
      tile("Calls", s.calls), tile("Response rate", s.replied ? Math.round((100 * s.responded) / s.replied) + "%" : "n/a"), tile("Cost per post", money(s.costPerLead))),
    h("p", { className: "block meta" }, `${s.runs} runs, ${money(s.cost)} total.${state.demo ? " These are sample numbers, not for your resume." : ""}`),
    s.recent.map((r) => h("div", { className: "block" }, h("h2", {}, r.query),
      h("p", { className: r.error ? "error" : "meta" }, r.error || `${r.fresh} new of ${r.found}, ${r.rejected} rejected, ${money(r.cost_usd)}`),
      h("p", { className: "meta" }, new Date(r.at).toLocaleString()))),
  ];
}

function profileView() {
  const text = h("textarea", { rows: 7, maxLength: 800, value: state.profile, placeholder: "Who you are, what you have shipped, what role you want. Only write what you can defend in an interview.", ariaLabel: "Your profile" });
  return [h("div", { className: "block" },
    h("p", { className: "meta" }, "Grok uses this to rank posts and write drafts."), text,
    h("div", { className: "row" }, btn("Save profile", async () => { await api("/profile", "PUT", { profile: text.value }); await refresh(); toast("Profile saved"); }, { className: "primary push" })))];
}

function rail() {
  const s = state.stats;
  const bar = (label, value, max) => h("div", { className: "bar" }, h("div", {}, h("span", {}, label), h("b", {}, value)), h("progress", { max: max || 1, value: max ? value : 0, ariaLabel: label }));
  $rail.replaceChildren(h("div", { className: "panel" },
    h("h2", {}, "Your funnel"),
    bar("Found", s.found, s.found), bar("Replied", s.replied, s.found), bar("Responded", s.responded, s.found), bar("Calls", s.calls, s.found),
    h("p", { className: "meta bar" }, state.demo ? "Demo mode costs nothing." : `${money(state.spentToday)} of ${money(state.budget)} spent today, ${state.model}`)));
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
  document.getElementById("mode").hidden = !state.demo;
  document.body.dataset.view = name;
  $view.replaceChildren(...content.flat().filter(Boolean));
  rail();
}
async function refresh() { state = await api("/state"); await render(); }

addEventListener("keydown", (e) => {
  if (e.key !== "/" || e.target.closest("input, textarea, dialog")) return;
  e.preventDefault();
  document.querySelector(".query")?.focus();
});
addEventListener("hashchange", attempt(render));
attempt(refresh)();
