// Keyboard, mouse and trackpad. Bindings are data, so the settings screen can change them later.
export const BINDINGS = {
  up: ["KeyW", "ArrowUp"], down: ["KeyS", "ArrowDown"], left: ["KeyA", "ArrowLeft"], right: ["KeyD", "ArrowRight"],
  primary: ["Mouse0", "KeyJ"], secondary: ["Mouse2", "KeyF"], power: ["KeyQ"], dash: ["Space"], guard: ["KeyE", "ShiftLeft"], ultimate: ["KeyR"],
  cancel: ["KeyC"],
};
const LABELS = { Mouse0: "Click", Mouse2: "Right click", Space: "Space" };
export const keyLabel = (action, bindings = BINDINGS) => LABELS[bindings[action][0]] ?? bindings[action][0].replace(/^Key|^Digit/, "");

export class Controls {
  constructor(target, bindings = BINDINGS) {
    this.bindings = bindings; this.held = new Set(); this.pressed = []; this.cancelled = false; this.pointer = { x: 0, y: 0, seen: false }; this.enabled = false;
    const down = (code, event) => {
      const action = Object.keys(this.bindings).find((name) => this.bindings[name].includes(code));
      if (!action || !this.enabled) return false;
      event.preventDefault();
      if (!this.held.has(code)) { this.held.add(code); if (action === "cancel") this.cancelled = true; else if (!["up", "down", "left", "right"].includes(action)) this.pressed.push(action); }
      return true;
    };
    addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      if (e.target.tagName === "BUTTON" && /^(Space|Enter)$/.test(e.code)) return;
      down(e.code, e);
    });
    addEventListener("keyup", (e) => this.held.delete(e.code));
    target.addEventListener("pointerdown", (e) => {
      this.#move(e, target); target.focus({ preventScroll: true });
      // Control-click is a right click on a Mac trackpad.
      down(e.button === 2 || (e.button === 0 && e.ctrlKey) ? "Mouse2" : `Mouse${e.button}`, e);
    });
    addEventListener("pointerup", (e) => { if (e.button === 0) this.held.delete("Mouse0"); if (e.button === 2 || e.button === 0) this.held.delete("Mouse2"); });
    addEventListener("pointermove", (e) => this.#move(e, target));
    target.addEventListener("contextmenu", (e) => e.preventDefault());
    addEventListener("blur", () => this.release());
    document.addEventListener("visibilitychange", () => this.release());
  }
  #move(e, target) { const box = target.getBoundingClientRect(); this.pointer = { x: e.clientX - box.left, y: e.clientY - box.top, seen: true }; }
  release() { this.held.clear(); this.pressed = []; }
  is(action) { return this.bindings[action].some((code) => this.held.has(code)); }
  /** One tick of input. Presses are handed over once. */
  take(aim) {
    const input = { mx: this.is("right") - this.is("left"), mz: this.is("down") - this.is("up"), ax: aim.x, az: aim.z, press: this.pressed, hold: this.is("primary"), cancel: this.cancelled };
    this.pressed = []; this.cancelled = false;
    return input;
  }
}
