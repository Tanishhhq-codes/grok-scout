// Every string goes through textContent, so feed content can never inject HTML.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k in el && k !== "list") el[k] = v;
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  el.append(...kids.flat(2).filter((k) => k !== null && k !== false && k !== undefined));
  return el;
}

export function svg(tag, attrs, ...kids) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}

export const icon = (d) => svg("svg", { class: "icon", viewBox: "0 0 24 24", "aria-hidden": "true" }, svg("path", { d }));

export const ring = (score) => svg("svg", { class: "ring" + (score >= 75 ? " high" : ""), viewBox: "0 0 40 40", role: "img", "aria-label": `Fit ${score} out of 100` },
  svg("circle", { cx: 20, cy: 20, r: 17 }),
  svg("circle", { class: "arc", cx: 20, cy: 20, r: 17, pathLength: 100, "stroke-dasharray": `${score} 100`, transform: "rotate(-90 20 20)" }),
  svg("text", { x: 20, y: 24.5 }, String(score)));

export function avatar(name) {
  const el = h("span", { className: "avatar", ariaHidden: "true" }, (name.replace(/^@/, "")[0] || "?").toUpperCase());
  const hue = [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
  el.style.background = `linear-gradient(135deg, hsl(${hue} 65% 45%), hsl(${(hue + 60) % 360} 70% 20%))`;
  return el;
}

export const ago = (ms) => {
  const hours = Math.max(0, Math.round((Date.now() - ms) / 3_600_000));
  return hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`;
};

let timer;
export function toast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  clearTimeout(timer);
  timer = setTimeout(() => (el.textContent = ""), 3000);
}
export const attempt = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); } };
export const btn = (label, onclick, props = {}) => h("button", { type: "button", onclick: attempt(onclick), ...props }, label);
// "noopener" without "noreferrer": job feeds ask to see where their traffic comes from.
export const out = (href, label, className = "button") => h("a", { className, href, target: "_blank", rel: "noopener" }, label);

export function download(name, text, type) {
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Cross-fades between states where the browser supports it. */
export function transition(update) {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return update();
  document.startViewTransition(update);
}
