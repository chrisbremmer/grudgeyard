// Everything on screen that belongs to a match: score, clock, banners, the yard change cards and the result.
import { CHANGES } from "../sim/changes.js";
import { TIMES, WINS, zoneAt } from "../match/rules.js";

const $ = (id) => document.getElementById(id);
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const HOW = {
  "The drop": (k, v) => (k ? `${k} dropped ${v} into a pit` : `${v} fell`),
  "Through the wall": (k, v) => `${k ?? "Something"} put ${v} through a wall`,
  Slammed: (k, v) => `${k ?? "Something"} slammed ${v} into a wall`,
  "The closing yard": (k, v) => `The closing yard got ${v}`,
};

export class MatchScreen {
  constructor({ onPick, sound }) {
    this.onPick = onPick; this.sound = sound; this.shown = ""; this.flash = null;
    addEventListener("keydown", (e) => { const n = ["Digit1", "Digit2", "Digit3"].indexOf(e.code); if (n >= 0 && !$("pick").hidden && !this.locked) this.#choose(n); });
  }

  start(bout) {
    this.bout = bout; this.shown = ""; this.flash = null; this.lastCount = 0; this.wasUp = false; this.wasClosing = false;
    setText($("myName"), bout.players[bout.me].name); setText($("foeName"), bout.players[bout.foe].name);
    for (const id of ["pick", "result", "banner"]) $(id).hidden = true;
  }
  stop() { this.bout = null; for (const id of ["pick", "result", "banner"]) $(id).hidden = true; }

  #choose(n) {
    this.locked = true; this.onPick(n); this.sound.play("picked");
    [...$("cards").children].forEach((c, i) => { c.disabled = i !== n; c.classList.toggle("chosen", i === n); });
  }
  #banner(title, detail = "", small = false) {
    $("banner").classList.toggle("small", small);
    $("banner").hidden = !title; if (title) { setText($("banner").children[0], title); setText($("banner").children[1], detail); } }

  update(dt) {
    const b = this.bout; if (!b) return;
    const { m, me } = b, foe = 1 - me, names = b.players.map((p) => p.name);
    [...document.querySelectorAll(".side.me i")].forEach((dot, i) => dot.classList.toggle("on", i >= WINS - m.score[me]));
    [...document.querySelectorAll(".side.foe i")].forEach((dot, i) => dot.classList.toggle("on", i < m.score[foe]));
    const closeAt = TIMES.close - (m.changes.includes("hurry") ? TIMES.hurry : 0), left = Math.ceil(closeAt - m.t), closing = !!zoneAt(m, b.world.yard.bell);
    setText($("clock"), m.phase !== "fight" ? "–" : closing ? "Closing" : String(left)); $("clock").classList.toggle("hot", closing);
    if (closing && !this.wasClosing) { this.sound.play("closing"); this.flash = { title: "Get to the bell", detail: "Outside the line you burn", t: 1.8 }; }
    if (m.bell.up && !this.wasUp && m.phase === "fight") { this.sound.play("bellUp"); if (m.round === 1 && m.bell.rung === 0) this.flash = { title: "The bell is up", detail: "Stand under it alone for health and energy", t: 2.4 }; }
    this.wasClosing = closing; this.wasUp = m.bell.up;

    const key = `${m.phase}:${m.round}`, fresh = key !== this.shown; this.shown = key;
    if (fresh) { $("pick").hidden = m.phase !== "pick"; $("result").hidden = m.phase !== "end"; this.flash = null; }
    if (m.phase === "ready") {
      const count = Math.ceil(TIMES.ready - m.t), last = m.changes.at(-1);
      if (count !== this.lastCount && count > 0) this.sound.play("tick"); this.lastCount = count;
      this.#banner(m.score[0] === WINS - 1 && m.score[1] === WINS - 1 ? "Last round" : `Round ${m.round}`, m.round > 1 && last ? `${this.chooser ?? "Nobody"} chose: ${CHANGES[last].name}` : m.changesOn ? "First to three" : "First to three. The yard won't change");
    } else if (m.phase === "fight") {
      if (fresh) { this.sound.play("fight"); this.flash = { title: "Fight", detail: "", t: 0.7 }; }
      if (this.flash && (this.flash.t -= dt) <= 0) this.flash = null;
      this.#banner(this.flash?.title, this.flash?.detail, !!this.flash?.detail);
    } else if (m.phase === "over") {
      const ko = b.lastKo, victim = ko && names[ko.id === "p0" ? 0 : 1], killer = ko?.by && ko.by !== ko.id ? names[ko.by === "p0" ? 0 : 1] : null;
      const how = m.winner === null ? "You took each other out" : ko ? (HOW[ko.cause] ?? ((k, v) => (k ? `${k} finished ${v} with ${ko.cause}` : `${v} is down`)))(killer, victim) : "";
      this.#banner(m.winner === null ? "Nobody's round" : m.winner === me ? "Your round" : `${names[foe]}'s round`, how);
    } else if (m.phase === "pick") { this.#banner(""); this.#pick(fresh, m, me, names); }
    else { this.#banner(""); if (fresh) this.#result(m, me, names); }
  }

  #pick(fresh, m, me, names) {
    const mine = m.chooser === me; this.chooser = mine ? "You" : names[m.chooser];
    if (fresh) {
      this.locked = !mine;
      setText($("pick").querySelector("h2"), mine ? "Change the yard" : `${names[1 - me]} is changing the yard`);
      $("cards").replaceChildren(...m.options.map((id, i) => {
        const card = document.createElement("button"), title = document.createElement("b"), line = document.createElement("span");
        card.type = "button"; card.disabled = !mine; title.textContent = mine ? `${i + 1}. ${CHANGES[id].name}` : CHANGES[id].name; line.textContent = CHANGES[id].line;
        card.append(title, line); card.addEventListener("click", () => { if (!this.locked) this.#choose(i); }); return card;
      }));
    }
    const left = Math.max(0, Math.ceil(TIMES.pick - m.t));
    setText($("pickTime"), mine ? `Click one or press 1, 2 or 3. ${left} s left` : `${left} s left`);
  }

  #result(m, me, names) {
    const won = m.score[me] > m.score[1 - me], [a, b] = [this.bout.stats[me], this.bout.stats[1 - me]];
    this.sound.play(won ? "won" : "lost");
    setText($("result").querySelector("h2"), won ? "You win" : `${names[1 - me]} wins`);
    setText($("resultScore"), `${m.score[me]} rounds to ${m.score[1 - me]}`);
    const rows = [[names[me], "", names[1 - me]], [a.damage, "Damage", b.damage], [a.slams, "Slams", b.slams], [a.walls, "Walls broken", b.walls], [a.drops, "Dropped in pits", b.drops]];
    $("result").querySelector("tbody").replaceChildren(...rows.map((cells) => { const tr = document.createElement("tr"); tr.append(...cells.map((c) => { const td = document.createElement("td"); td.textContent = c; return td; })); return tr; }));
  }
}
