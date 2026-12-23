// The settings window: keys, sound, screen shake and team colours. Everything is remembered on this device.
import { BINDINGS, DEFAULTS, keyLabel, rebind } from "../input/controls.js";

const $ = (id) => document.getElementById(id);
const ACTIONS = [["up", "Move up"], ["down", "Move down"], ["left", "Move left"], ["right", "Move right"], ["primary", "Main attack"], ["secondary", "Launch"], ["dash", "Dodge"], ["guard", "Guard"], ["power", "Power attack"], ["ultimate", "Ultimate"], ["cancel", "Cancel an attack"]];
const REFUSED = new Set(["Escape", "Backquote", "MetaLeft", "MetaRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "Tab", "Enter"]);

export class Settings {
  /** onKeys runs when a key changes. onOpen and onClose let the game stop listening for moves meanwhile. */
  constructor({ store, onKeys, onOpen, onClose }) {
    Object.assign(this, { store, onKeys, waiting: null });
    const saved = store.get("keys", null);
    if (saved && typeof saved === "object") for (const [action] of ACTIONS) if (Array.isArray(saved[action]) && saved[action].length && saved[action].every((c) => typeof c === "string")) BINDINGS[action] = saved[action];
    $("openSettings").addEventListener("click", () => { onOpen(); this.#draw(); $("settings").showModal(); });
    $("settings").addEventListener("close", () => { this.waiting = null; onClose(); });
    $("closeSettings").addEventListener("click", () => $("settings").close());
    $("resetKeys").addEventListener("click", () => { Object.assign(BINDINGS, structuredClone(DEFAULTS)); this.#changed(); });
    addEventListener("keydown", (e) => {
      if (!this.waiting) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.code === "Escape") { this.waiting = null; this.#draw(); } else if (!REFUSED.has(e.code)) this.#take(e.code);
    }, true);
    // A left press is followed by a click, which must not also press whatever is under it. A right press isn't.
    $("settings").addEventListener("pointerdown", (e) => { this.skipClick = false; if (this.waiting && e.button !== 1) { e.preventDefault(); e.stopPropagation(); const right = e.button === 2 || e.ctrlKey; this.skipClick = !right; this.#take(right ? "Mouse2" : "Mouse0"); } }, true);
    $("settings").addEventListener("click", (e) => { if (this.skipClick) { this.skipClick = false; e.preventDefault(); e.stopPropagation(); } }, true);
    $("settings").addEventListener("contextmenu", (e) => e.preventDefault());
  }
  get open() { return $("settings").open; }
  #take(code) { rebind(this.waiting, code); this.waiting = null; this.#changed(); }
  #changed() { this.store.set("keys", BINDINGS); this.#draw(); this.onKeys(); }
  #draw() {
    $("keys").replaceChildren(...ACTIONS.map(([action, label]) => {
      const li = document.createElement("li"), name = document.createElement("span"), button = document.createElement("button");
      name.textContent = label; button.type = "button"; button.textContent = this.waiting === action ? "Press a key" : keyLabel(action);
      button.setAttribute("aria-label", `${label}: ${button.textContent}`); button.setAttribute("aria-pressed", String(this.waiting === action));
      button.addEventListener("click", () => { this.waiting = action; this.#draw(); });
      li.append(name, button); return li;
    }));
  }
}
