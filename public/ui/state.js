import { emptyState, restore } from "../core/store.js";
import { toast } from "./dom.js";

const KEY = "grok-scout:v2", OLD = "grok-scout:v1";
export const storage = (area, key, value) => {
  try {
    if (value === undefined) return window[area].getItem(key);
    window[area].setItem(key, value);
  } catch { return value === undefined ? null : false; }
  return true;
};

export let state = emptyState();
try { state = restore(JSON.parse(storage("localStorage", KEY) || storage("localStorage", OLD))); } catch { /* start fresh */ }

export function save() {
  if (storage("localStorage", KEY, JSON.stringify(state)) === false) toast("This browser is not saving data. Download a backup before closing.");
}
export function replace(next) { state = next; save(); }

// a second open tab must not overwrite newer data
export function onExternalChange(fn) {
  addEventListener("storage", (e) => {
    if (e.key !== KEY || !e.newValue) return;
    try { state = restore(JSON.parse(e.newValue)); } catch { return; }
    fn();
  });
}
