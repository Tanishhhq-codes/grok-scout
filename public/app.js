import { h, icon, btn, toast, attempt, transition } from "./ui/dom.js";
import { state, save, onExternalChange } from "./ui/state.js";
import { loadFeeds, feed } from "./ui/data.js";
import { needsFollowUp } from "./core/store.js";
import { discover, recompute, step, act, current, ui } from "./views/discover.js";
import { pipeline } from "./views/pipeline.js";
import { xsearch } from "./views/x.js";
import { insights, settings } from "./views/insights.js";

const VIEWS = {
  discover: ["Discover", discover, "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 5 5"],
  pipeline: ["Pipeline", pipeline, "M4 4h4v16H4zM10 4h4v11h-4zM16 4h4v7h-4z"],
  x: ["X search", xsearch, "M4 4l16 16M20 4 4 20"],
  insights: ["Insights", insights, "M4 20V10M10 20V4M16 20v-7M22 20H2"],
  settings: ["Profile", settings, "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9c1-5 15-5 16 0"],
};
const route = () => (Object.hasOwn(VIEWS, location.hash.slice(1)) ? location.hash.slice(1) : "discover");
const $view = document.getElementById("view");
const $nav = document.getElementById("nav");
const badge = h("span", { className: "badge", title: "Follow-ups due" });

for (const [id, [label, , d]] of Object.entries(VIEWS)) $nav.append(h("a", { href: `#${id}` }, icon(d), h("span", {}, label), id === "pipeline" ? badge : null));
$nav.append(btn("Command menu", () => palette(), { className: "cmd", title: "Ctrl or Cmd + K" }));

function updateBadge() {
  const due = state.tracked.filter((t) => needsFollowUp(t)).length;
  badge.textContent = due || "";
}

function render() {
  const name = route(), [label, view] = VIEWS[name];
  document.title = `${label} · Grok Scout`;
  document.body.dataset.view = name;
  $nav.querySelectorAll("a").forEach((a) => a.toggleAttribute("aria-current", a.hash === `#${name}`));
  $view.replaceChildren(view());
  updateBadge();
}

function palette() {
  if (document.querySelector("dialog.palette")) return;
  const commands = [
    ...Object.entries(VIEWS).map(([id, [label]]) => [`Go to ${label}`, () => (location.hash = id)]),
    ...["react intern", "full-stack remote", "rust", "security", "web3", "game developer"].map((q) => [`Search ${q}`, () => { ui.query = q; location.hash = "discover"; render(); }]),
    ...state.searches.map((q) => [`Saved search: ${q}`, () => { ui.query = q; location.hash = "discover"; render(); }]),
  ];
  const input = h("input", { placeholder: "Type a command or a search", ariaLabel: "Command" });
  const list = h("div", { className: "commands" });
  const dialog = h("dialog", { className: "palette", ariaLabel: "Command menu" }, input, list);
  let items = [];
  const paint = () => {
    const q = input.value.trim().toLowerCase();
    items = commands.filter(([l]) => l.toLowerCase().includes(q));
    if (q) items.push([`Search roles for “${input.value.trim()}”`, () => { ui.query = input.value.trim(); location.hash = "discover"; render(); }]);
    list.replaceChildren(...items.slice(0, 8).map(([l, run]) => btn(l, () => { dialog.close(); run(); })));
  };
  input.oninput = paint;
  input.onkeydown = (e) => {
    if (e.key === "Enter") { e.preventDefault(); list.querySelector("button")?.click(); }
    if (e.key === "ArrowDown") { e.preventDefault(); list.querySelector("button")?.focus(); }
  };
  list.onkeydown = (e) => {
    const to = e.key === "ArrowDown" ? e.target.nextElementSibling : e.key === "ArrowUp" ? e.target.previousElementSibling || input : null;
    if (to) { e.preventDefault(); to.focus(); }
  };
  dialog.addEventListener("close", () => dialog.remove());
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
  paint();
  dialog.showModal();
}

addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); return palette(); }
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest("input, textarea, select, dialog")) return;
  if (route() !== "discover") return;
  if (e.key === "/") { e.preventDefault(); document.querySelector(".query")?.focus(); }
  else if (e.key === "j") step(1);
  else if (e.key === "k") step(-1);
  else if (e.key === "s") act("saved");
  else if (e.key === "x") act("hide");
  else if (e.key === "o" && current()) window.open(current().applyUrl, "_blank", "noopener");
});
addEventListener("hashchange", () => transition(render));
addEventListener("rerender", () => (document.querySelector("dialog.sheet[open]") ? null : render()));
addEventListener("data", updateBadge);
onExternalChange(render);

render();
attempt(async () => {
  await loadFeeds(() => {
    if (route() === "discover") recompute();
    else if (route() === "insights" && !feed.pending) render();
  });
  if (feed.failed.length === 7) toast("Could not load listings. Check your connection.");
  state.lastVisit = Date.now(); // "New" badges compare against the previous visit
  save();
})();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
