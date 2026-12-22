import { h, btn, out, avatar, ago, ring, toast, attempt } from "../ui/dom.js";
import { state, save, storage } from "../ui/state.js";
import { xSearchUrl, fromXLink, track } from "../core/store.js";

const ui = { query: "full-stack intern remote", days: 7, running: false, note: "", error: false, leads: [] };
let key = storage("sessionStorage", "xai-key") || ""; // this tab only
const rerender = () => dispatchEvent(new Event("rerender"));

async function grok() {
  if (ui.running) return;
  Object.assign(ui, { running: true, error: false, note: "Grok is searching X. This can take a few minutes." });
  rerender();
  try {
    const res = await fetch("/api/grok", { method: "POST", headers: { "content-type": "application/json", "x-xai-key": key }, body: JSON.stringify({ query: ui.query, days: ui.days, profile: state.profile }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Search failed. Try again shortly.");
    ui.leads = data.leads;
    ui.note = `${data.leads.length} posts found${data.rejected ? `, ${data.rejected} rejected by link checks` : ""}${data.costUsd ? `. Cost $${data.costUsd.toFixed(3)}` : ""}.`;
  } catch (e) {
    Object.assign(ui, { error: true, note: e.message });
  }
  ui.running = false;
  rerender();
}

function lead(l) {
  const save_ = () => {
    const item = fromXLink(l.url);
    if (!item) throw new Error("That post link is too old to track.");
    track(state, { ...item, company: l.name, summary: l.summary }).draft = l.draft;
    ui.leads = ui.leads.filter((x) => x !== l);
    save(); toast("Saved to pipeline"); rerender();
  };
  return h("article", { className: "post" }, avatar(l.name),
    h("div", { className: "row-main" }, h("b", {}, l.name), h("span", { className: "meta" }, `@${l.handle}, ${ago(l.postedAt)} ago${l.cited ? "" : ". Not in Grok's citations, open it to check"}`),
      h("p", {}, l.summary), h("p", { className: "meta" }, l.whyFit), h("p", { className: "summary" }, l.draft),
      h("div", { className: "actions" }, out(l.url, "View post"), out(`https://x.com/intent/post?in_reply_to=${encodeURIComponent(l.postId)}&text=${encodeURIComponent(l.draft)}`, "Reply on X", "button primary"), btn("Save", save_))),
    ring(l.score));
}

export function xsearch() {
  const query = h("input", { type: "search", className: "query", value: ui.query, maxLength: 200, ariaLabel: "What are you looking for on X?", oninput: (e) => (ui.query = e.target.value) });
  const days = h("select", { ariaLabel: "Time window", onchange: (e) => (ui.days = Number(e.target.value)) }, [3, 7, 14, 30].map((d) => h("option", { value: d, selected: d === ui.days }, `Last ${d} days`)));
  const keyInput = h("input", { type: "password", value: key, autocomplete: "off", placeholder: "xAI API key from console.x.ai", ariaLabel: "Your xAI API key", oninput: (e) => { key = e.target.value.trim(); storage("sessionStorage", "xai-key", key); } });
  const paste = h("input", { type: "url", placeholder: "https://x.com/name/status/…", ariaLabel: "X post link" });
  const form = h("form", { className: "actions" }, paste, h("button", {}, "Add to pipeline"));
  form.onsubmit = attempt((e) => {
    e.preventDefault();
    const item = fromXLink(paste.value);
    if (!item) throw new Error("Paste a full x.com post link from the last 60 days.");
    if (state.tracked.some((t) => t.id === item.id)) throw new Error("That post is already tracked.");
    track(state, item); save(); paste.value = ""; toast("Added to pipeline");
  });
  return h("div", { className: "page" },
    h("section", { className: "panel" }, h("h2", {}, "Search X for hiring posts"), h("p", { className: "meta" }, "Free. Opens a ready-made search on X, so you need an X login."),
      query, h("div", { className: "actions" }, days, btn("Open search on X", () => { window.open(xSearchUrl(ui.query, ui.days), "_blank", "noopener"); }, { className: "primary" }))),
    h("section", { className: "panel" }, h("h2", {}, "Track a post you found"), form),
    h("section", { className: "panel" }, h("h2", {}, "Let Grok search for you"), h("p", { className: "meta" }, "Optional, uses the query above. xAI bills your key for each search, so set a spending limit. The key stays in this tab and is sent only to run your search."),
      h("div", { className: "actions" }, keyInput, btn(ui.running ? "Searching…" : "Search with Grok", grok, { disabled: ui.running }))),
    ui.note && h("p", { className: ui.error ? "error" : "meta", role: "status" }, ui.note),
    ui.leads.map(lead));
}
