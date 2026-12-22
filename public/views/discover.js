import { h, btn, ring, avatar, ago, out, toast } from "../ui/dom.js";
import { state, save } from "../ui/state.js";
import { feed, loadFeeds, SOURCE_NAMES } from "../ui/data.js";
import { search, gaps, draftFor } from "../core/rank.js";
import { track } from "../core/store.js";

const PAGE = 40;
export const ui = { query: "", filters: { early: false, remote: false, open: true, days: 120, sources: [], sort: "match" }, selected: null, picked: false, shown: PAGE };
const previousVisit = state.lastVisit;
let results = [];
let listEl, detailEl, statusEl;

const WIDE = () => matchMedia("(min-width: 1000px)").matches;

export function recompute() {
  const hidden = new Set([...state.hidden, ...state.tracked.map((t) => t.id)]);
  results = search(feed.jobs, { query: ui.query, profile: state.profile, filters: ui.filters, hidden });
  if (!listEl?.isConnected) return;
  // follow the top result until the user chooses one, as sources arrive one by one
  if (!ui.picked || !results.some((j) => j.id === ui.selected)) ui.selected = WIDE() ? results[0]?.id ?? null : null;
  paint();
}

const badges = (j) => [
  j.level === "early" && h("span", { className: "tag good" }, "Early career"),
  j.region === "india" ? h("span", { className: "tag good" }, "India") : j.region === "global" ? h("span", { className: "tag good" }, "Open worldwide")
    : j.region === "check" ? h("span", { className: "tag" }, "Region not stated") : null,
  j.remote && h("span", { className: "tag" }, "Remote"),
  j.salary && h("span", { className: "tag" }, j.salary),
  previousVisit > 0 && j.postedAt > previousVisit && h("span", { className: "tag new" }, "New"),
];

function row(j) {
  return h("button", { type: "button", className: "row-job", "data-id": j.id, "aria-pressed": String(j.id === ui.selected), onclick: () => select(j.id, true) },
    avatar(j.company),
    h("span", { className: "row-main" },
      h("b", {}, j.title),
      h("span", { className: "meta" }, `${j.company}${j.location ? `, ${j.location}` : ""}`),
      h("span", { className: "tags" }, badges(j))),
    h("span", { className: "row-side" }, ring(j.score), h("span", { className: "meta" }, ago(j.postedAt))));
}

export function select(id, open) {
  ui.selected = id;
  ui.picked = true;
  listEl.querySelectorAll(".row-job").forEach((el) => el.setAttribute("aria-pressed", String(el.dataset.id === id)));
  listEl.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });
  paintDetail();
  if (open && !WIDE()) openSheet();
}

export function step(delta) {
  if (!results.length) return;
  const i = results.findIndex((j) => j.id === ui.selected);
  const next = Math.max(0, Math.min(results.length - 1, i + delta));
  if (next >= ui.shown) { ui.shown += PAGE; paint(); }
  select(results[next].id);
}

export const current = () => results.find((j) => j.id === ui.selected);

/** Save, apply or hide the selected job, then move to the next one. */
export function act(kind, job = current()) {
  if (!job) return;
  const i = results.findIndex((j) => j.id === job.id);
  if (kind === "hide") { state.hidden.push(job.id); toast("Hidden"); }
  else { const item = track(state, job, kind); item.draft ||= draftFor(job, state.profile); toast(kind === "applied" ? "Marked as applied" : "Saved to pipeline"); }
  save();
  document.querySelector("dialog.sheet")?.close();
  ui.selected = results[i + 1]?.id ?? results[i - 1]?.id ?? null;
  recompute();
  dispatchEvent(new Event("data"));
}

function detail(j) {
  const draft = h("textarea", { rows: 4, maxLength: 600, value: draftFor(j, state.profile), ariaLabel: "Draft message" });
  const missing = state.profile ? gaps(j, state.profile) : [];
  const mail = j.email && out("#", "Email", "button");
  if (mail) mail.onclick = () => (mail.href = `mailto:${j.email}?subject=${encodeURIComponent(`${j.title} at ${j.company}`)}&body=${encodeURIComponent(draft.value)}`);
  return h("div", { className: "detail-body" },
    h("div", { className: "detail-head" }, avatar(j.company), h("div", {}, h("h2", {}, j.title), h("p", { className: "meta" }, `${j.company}${j.location ? `, ${j.location}` : ""}`)), ring(j.score)),
    h("div", { className: "tags" }, badges(j)),
    h("div", { className: "actions" },
      out(j.applyUrl, j.source === "hn" ? "Open apply link" : "Apply", "button primary"),
      btn("Save", () => act("saved", j)),
      btn("I applied", () => act("applied", j)),
      btn("Hide", () => act("hide", j))),
    j.summary && h("p", { className: "summary" }, j.summary),
    j.tags.length ? h("p", { className: "meta" }, j.tags.join(", ")) : null,
    j.matched.length ? h("p", {}, h("b", {}, "Matches "), j.matched.join(", ")) : null,
    missing.length ? h("p", {}, h("b", {}, "Not in your profile "), missing.join(", ")) : null,
    !state.profile && h("p", { className: "hint" }, h("a", { href: "#settings" }, "Add your profile"), " to see skill gaps and get a personal draft."),
    h("h3", {}, "Message draft"), draft,
    h("div", { className: "actions" }, mail, btn("Copy message", async () => { await navigator.clipboard.writeText(draft.value); toast("Message copied"); })),
    h("p", { className: "meta source" }, `Posted ${ago(j.postedAt)} ago. Source: `, out(j.url, SOURCE_NAMES[j.source], ""), ". Check the listing for eligibility before applying."));
}

function paintDetail() {
  const j = current();
  detailEl.replaceChildren(j ? detail(j) : h("div", { className: "empty" }, h("p", {}, "Pick a role to see the details.")));
  detailEl.scrollTop = 0;
}

function openSheet() {
  const j = current();
  if (!j) return;
  const dialog = h("dialog", { className: "sheet", ariaLabel: j.title }, btn("Close", () => dialog.close(), { className: "close" }), detail(j));
  dialog.addEventListener("close", () => dialog.remove());
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
  dialog.showModal();
}

function paint() {
  const loading = feed.pending > 0;
  statusEl.textContent = loading ? `Loading sources, ${results.length} matches so far`
    : `${results.length.toLocaleString()} matches from ${feed.jobs.length.toLocaleString()} live listings${feed.failed.length ? `. Unavailable now: ${[...new Set(feed.failed.map((f) => SOURCE_NAMES[f]))].join(", ")}` : ""}`;
  const rows = results.slice(0, ui.shown).map(row);
  if (!rows.length && loading) rows.push(...[1, 2, 3, 4, 5].map(() => h("div", { className: "ghost" }, h("i"), h("i"), h("i"))));
  if (!rows.length && !loading) rows.push(h("div", { className: "empty" }, h("h2", {}, feed.jobs.length ? "No matches" : "Could not load listings"),
    h("p", {}, feed.jobs.length ? "Try fewer keywords, or turn off a filter. Early-career roles are scarce, so widen the time window." : "Check your connection and try again."),
    !feed.jobs.length && btn("Try again", () => loadFeeds(recompute))));
  if (results.length > ui.shown) rows.push(btn(`Show more (${results.length - ui.shown} left)`, () => { ui.shown += PAGE; paint(); }, { className: "more" }));
  listEl.replaceChildren(...rows);
  paintDetail();
}

export function discover() {
  let wait;
  const reset = () => { ui.shown = PAGE; ui.picked = false; recompute(); listEl.scrollTop = 0; };
  const query = h("input", { type: "search", className: "query", value: ui.query, maxLength: 200, placeholder: "Search roles or skills: react, rust, security, intern", ariaLabel: "Search roles" });
  query.oninput = () => { ui.query = query.value; clearTimeout(wait); wait = setTimeout(reset, 180); };

  const chip = (key, label) => {
    const el = btn(label, () => { ui.filters[key] = !ui.filters[key]; el.setAttribute("aria-pressed", String(ui.filters[key])); reset(); }, { className: "chip", "aria-pressed": String(ui.filters[key]) });
    return el;
  };
  const select_ = (label, value, options, onchange) => h("select", { ariaLabel: label, onchange: (e) => onchange(e.target.value) }, options.map(([v, text]) => h("option", { value: v, selected: String(value) === String(v) }, text)));
  const sourceGroups = [["", "All sources"], ["greenhouse,ashby,lever", "Company boards"], ["hn", "Hacker News"], ["remotive,remoteok,jobicy", "Remote job feeds"]];

  const saved = state.searches.map((q) => btn(q, () => { ui.query = q; query.value = q; reset(); }, { className: "chip" }));
  listEl = h("div", { className: "list", "aria-label": "Matching roles" });
  detailEl = h("aside", { className: "detail", "aria-label": "Role details" });
  statusEl = h("p", { className: "meta status", role: "status" });

  const view = h("div", { className: "discover" },
    h("div", { className: "toolbar" },
      h("div", { className: "search-row" }, query, btn("Save search", () => {
        const q = ui.query.trim();
        if (!q) throw new Error("Type a search first.");
        state.searches = [q, ...state.searches.filter((s) => s !== q)].slice(0, 12);
        save(); toast("Search saved"); dispatchEvent(new Event("rerender"));
      })),
      h("div", { className: "filters" },
        chip("early", "Intern and junior"), chip("remote", "Remote"), chip("open", "Open to India"),
        select_("Posted within", ui.filters.days, [[3, "Last 3 days"], [7, "Last week"], [30, "Last month"], [60, "Last 2 months"], [120, "Last 4 months"]], (v) => { ui.filters.days = Number(v); reset(); }),
        select_("Source", ui.filters.sources.join(), sourceGroups, (v) => { ui.filters.sources = v ? v.split(",") : []; reset(); }),
        select_("Sort", ui.filters.sort, [["match", "Best match"], ["new", "Newest"]], (v) => { ui.filters.sort = v; reset(); })),
      saved.length ? h("div", { className: "filters" }, saved, btn("Clear saved", () => { state.searches = []; save(); dispatchEvent(new Event("rerender")); }, { className: "chip" })) : null,
      statusEl),
    h("div", { className: "split" }, listEl, detailEl));
  queueMicrotask(recompute);
  return view;
}
