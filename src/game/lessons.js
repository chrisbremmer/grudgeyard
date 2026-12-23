// Short prompts that teach by doing. Each one waits for the thing to actually happen.
import { keyLabel } from "../input/controls.js";
const key = (action) => { const label = keyLabel(action); return /click/i.test(label) ? label : `Press ${label}`; };

export const LESSONS = { knell: [
  { text: () => "Move with W A S D", need: (g) => g.walked > 5 },
  { text: () => `${key("primary")} to swing your bell. Hold it to keep swinging`, event: (e, me) => e.type === "hit" && e.by === me },
  { text: () => `${key("secondary")} to launch the dummy. Aim it at a wall`, event: (e, me) => e.type === "slam" && e.by === me },
  { text: () => "Three slams break a wall. Break one", event: (e) => e.type === "wall" && e.broke },
  { text: () => "Now launch it through the gap, or into a pit", event: (e, me) => e.type === "fall" && e.by === me },
  { text: () => `It throws bricks. ${key("guard")} just before one lands to send it back`, start: "throw", event: (e, me) => e.type === "counter" && e.id === me },
  { text: () => `${key("dash")} to leap. Nothing can hit you in the air`, event: (e, me) => e.type === "land" && e.id === me },
  { text: () => `With half your energy, ${key("power").toLowerCase()} to send it through a wall in one hit`, event: (e, me) => e.type === "release" && e.ability === "smashOut" && e.id === me },
  { text: () => `Hit things to fill your energy, then ${key("ultimate").toLowerCase()} to drop the big bell`, event: (e) => e.type === "bellLands" },
], wick: [
  { text: () => "Move with W A S D", need: (g) => g.walked > 5 },
  { text: () => `${key("primary")} to throw embers. Hold it to keep throwing`, event: (e, me) => e.type === "hit" && e.by === me },
  { text: () => `${key("secondary")} to hook the dummy and yank it past you. Stand between it and a wall`, event: (e, me) => e.type === "slam" && e.by === me },
  { text: () => "Now stand past a pit and yank it in", event: (e, me) => e.type === "fall" && e.by === me },
  { text: () => `Get close, then ${key("guard").toLowerCase()} to blast it away`, event: (e, me) => e.type === "hit" && e.move === "Flare" && e.by === me },
  { text: () => `${key("dash")} to dart out of trouble`, event: (e, me) => e.type === "land" && e.id === me },
  { text: () => `With half your energy, ${key("power").toLowerCase()} to yank it through a wall in one hit`, event: (e, me) => e.type === "release" && e.ability === "longYank" && e.id === me },
  { text: () => `Hit things to fill your energy, then ${key("ultimate").toLowerCase()} for a line of fire`, event: (e) => e.type === "fireBursts" },
] };

export class Lessons {
  constructor(element, champion, at, { onStart, onDone }) {
    this.list = LESSONS[champion]; this.el = element; this.i = at; this.onStart = onStart; this.onDone = onDone; this.pause = 0; this.#show();
  }
  #show() {
    const lesson = this.list[this.i];
    this.el.classList.remove("done"); this.el.hidden = !lesson;
    if (!lesson) return;
    this.el.textContent = lesson.text();
    if (lesson.start) this.onStart(lesson.start);
  }
  update(game, events, me, dt) {
    if (this.pause > 0) { if ((this.pause -= dt) <= 0) { this.i++; this.#show(); } return; }
    const lesson = this.list[this.i];
    if (!lesson) return;
    if (lesson.need?.(game) || events.some((e) => lesson.event?.(e, me))) {
      this.pause = 0.9; this.el.classList.add("done"); this.onDone(this.i + 1);
      if (this.i === this.list.length - 1) { this.pause = 4; this.el.textContent = "That's everything. You're ready for a match"; }
    }
  }
}
