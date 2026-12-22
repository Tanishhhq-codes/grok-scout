import { h, btn, avatar, ago, out, toast, attempt, download } from "../ui/dom.js";
import { state, save } from "../ui/state.js";
import { STAGES, setStage, needsFollowUp, toCsv } from "../core/store.js";

const LABEL = { saved: "Saved", applied: "Applied", replied: "They replied", interview: "Interview", offer: "Offer", skipped: "Closed" };
let dragged = null;
const rerender = () => dispatchEvent(new Event("rerender"));
const move = (item, stage) => { setStage(item, stage); save(); toast(`Moved to ${LABEL[stage].toLowerCase()}`); rerender(); };

function open(item) {
  const draft = h("textarea", { rows: 4, maxLength: 600, value: item.draft, ariaLabel: "Message" });
  draft.oninput = () => { item.draft = draft.value; save(); };
  const notes = h("textarea", { rows: 3, maxLength: 2000, value: item.notes, ariaLabel: "Notes", placeholder: "Contact name, what you sent, interview dates" });
  notes.oninput = () => { item.notes = notes.value; save(); };
  const stage = h("select", { ariaLabel: "Stage" }, ["saved", ...STAGES.slice(1), "skipped"].map((s) => h("option", { value: s, selected: s === item.stage }, LABEL[s])));
  const dialog = h("dialog", { className: "sheet", ariaLabel: item.title });
  stage.onchange = () => { dialog.close(); move(item, stage.value); };
  const follow = `Hi ${item.company} team, following up on my note about the ${item.title} role. I'm still interested and happy to share more work. Thank you.`;
  dialog.append(btn("Close", () => dialog.close(), { className: "close" }), h("div", { className: "detail-body" },
    h("div", { className: "detail-head" }, avatar(item.company), h("div", {}, h("h2", {}, item.title), h("p", { className: "meta" }, `${item.company}${item.location ? `, ${item.location}` : ""}`))),
    needsFollowUp(item) && h("p", { className: "hint warn" }, `No reply for ${ago(item.touchedAt)}. Send one short follow-up. `,
      btn("Use follow-up text", () => { draft.value = follow; draft.oninput(); })),
    item.summary && h("p", { className: "summary" }, item.summary),
    h("div", { className: "actions" }, stage, out(item.applyUrl || item.url, "Open listing"),
      btn("Copy message", async () => { await navigator.clipboard.writeText(draft.value); toast("Message copied"); }),
      btn("Remove", () => { state.tracked.splice(state.tracked.indexOf(item), 1); save(); dialog.close(); rerender(); })),
    h("h3", {}, "Message"), draft, h("h3", {}, "Notes"), notes));
  dialog.addEventListener("close", () => { dialog.remove(); rerender(); });
  document.body.append(dialog);
  dialog.showModal();
}

function card(item) {
  return h("button", { type: "button", className: "card", draggable: true, onclick: () => open(item),
    ondragstart: (e) => { dragged = item; e.dataTransfer.setData("text/plain", item.id); }, ondragend: () => (dragged = null) },
    avatar(item.company),
    h("span", { className: "row-main" }, h("b", {}, item.title), h("span", { className: "meta" }, item.company),
      needsFollowUp(item) ? h("span", { className: "tag warn" }, "Follow up") : item.touchedAt ? h("span", { className: "meta" }, `${ago(item.touchedAt)} ago`) : null));
}

export function pipeline() {
  if (!state.tracked.length) return h("div", { className: "page" }, h("div", { className: "empty" }, h("h2", {}, "Your pipeline is empty"),
    h("p", {}, "Save a role from Discover and track it here from application to offer."), h("a", { className: "button primary", href: "#discover" }, "Find roles")));
  const columns = STAGES.map((stage) => {
    const list = state.tracked.filter((t) => t.stage === stage);
    const el = h("section", { className: "column" }, h("h2", {}, LABEL[stage], h("span", { className: "meta" }, ` ${list.length}`)),
      list.length ? list.map(card) : h("p", { className: "meta drop" }, "Drop here"));
    el.ondragover = (e) => { if (dragged) { e.preventDefault(); el.classList.add("over"); } };
    el.ondragleave = (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove("over"); };
    el.ondrop = attempt((e) => { e.preventDefault(); if (dragged) move(dragged, stage); });
    return el;
  });
  const closed = state.tracked.filter((t) => t.stage === "skipped");
  return h("div", { className: "page wide" },
    h("div", { className: "board" }, columns),
    closed.length ? h("details", {}, h("summary", {}, `Closed (${closed.length})`), h("div", { className: "closed" }, closed.map(card))) : null,
    h("div", { className: "actions" }, btn("Export CSV", () => download("grok-scout.csv", toCsv(state.tracked), "text/csv"))));
}
