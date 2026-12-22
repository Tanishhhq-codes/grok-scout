import { h, btn, toast, attempt, download } from "../ui/dom.js";
import { state, save, replace } from "../ui/state.js";
import { stats, restore, emptyState } from "../core/store.js";
import { feed } from "../ui/data.js";
import { SKILLS, has } from "../core/rank.js";

const rerender = () => dispatchEvent(new Event("rerender"));

/** What early-career listings ask for right now, from the loaded feeds. */
function demand() {
  const early = feed.jobs.filter((j) => j.level === "early");
  const skip = new Set(["ai", "game", "frontend", "backend", "full-stack"]);
  const top = SKILLS.filter((s) => !skip.has(s)).map((s) => [s, early.filter((j) => has(`${j.title} ${j.summary} ${j.tags.join(" ")}`, s)).length])
    .filter(([, n]) => n).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (!top.length) return null;
  return h("section", { className: "panel" }, h("h2", {}, "Skills early-career listings mention"),
    h("p", { className: "meta" }, `Counted across ${early.length} intern and junior listings loaded now.${state.profile ? " Ticked skills are in your profile." : ""}`),
    top.map(([s, n]) => h("div", { className: "bar" }, h("div", {}, h("span", {}, state.profile && has(state.profile, s) ? `${s} ✓` : s), h("b", {}, n)), h("progress", { max: top[0][1], value: n, ariaLabel: s }))));
}

export function insights() {
  const s = stats(state);
  const tile = (label, value) => h("div", {}, h("b", {}, value), h("span", { className: "meta" }, label));
  const max = Math.max(1, ...s.weeks);
  return h("div", { className: "page" },
    h("div", { className: "tiles" }, tile("Saved", s.saved), tile("Applied", s.applied), tile("Replies", s.replied), tile("Interviews", s.interviews), tile("Offers", s.offers), tile("Reply rate", s.applied ? Math.round((100 * s.replied) / s.applied) + "%" : "n/a")),
    h("section", { className: "panel" }, h("h2", {}, "Applications per week"),
      h("div", { className: "chart", role: "img", ariaLabel: `Applications in the last 8 weeks: ${s.weeks.join(", ")}` },
        s.weeks.map((n, i) => { const bar = h("i"); bar.style.height = `${Math.max(3, (100 * n) / max)}%`; return h("div", {}, h("span", {}, n || ""), bar, h("small", {}, i === 7 ? "now" : `${7 - i}w`)); }))),
    demand());
}

export function settings() {
  const text = h("textarea", { rows: 7, maxLength: 800, value: state.profile, ariaLabel: "Your profile", placeholder: "Skills, what you have shipped, the role you want. Example: React, Node, Rust. Built two projects. Looking for a remote internship." });
  const file = h("input", { type: "file", accept: "application/json", ariaLabel: "Backup file" });
  file.onchange = attempt(async () => {
    const data = JSON.parse(await file.files[0].text());
    if (![1, 2].includes(data?.version)) throw new Error("That is not a Grok Scout backup.");
    replace(restore(data)); toast("Backup restored"); rerender();
  });
  return h("div", { className: "page" },
    h("section", { className: "panel" }, h("h2", {}, "Your profile"), h("p", { className: "meta" }, "Used to rank roles and write drafts. It stays in your browser unless you search with Grok."), text,
      h("div", { className: "actions" }, btn("Save profile", () => { state.profile = text.value; save(); toast("Profile saved"); }, { className: "primary" }))),
    h("section", { className: "panel" }, h("h2", {}, "Your data"), h("p", { className: "meta" }, "No account. Saved roles and notes live in this browser only, so download a backup now and then."),
      h("div", { className: "actions" }, btn("Download backup", () => download("grok-scout-backup.json", JSON.stringify(state), "application/json")),
        btn("Unhide all roles", () => { state.hidden = []; save(); toast("Hidden roles restored"); }),
        btn("Delete all data", () => { if (!confirm("Delete your profile and pipeline from this browser?")) return; replace(emptyState()); toast("Data deleted"); rerender(); })),
      h("p", { className: "meta" }, "Restore a backup (replaces what is here) ", file)));
}
