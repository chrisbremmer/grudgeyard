// Everything on screen that belongs to a match: score, clock, banners, the yard change cards and the result.
import { CHANGES } from "../sim/changes.js";
import { TIMES, WINS, zoneAt } from "../match/rules.js";
import { awards, best } from "../match/awards.js";
import { CHAMPIONS } from "../sim/champions.js";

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
    const team = (side) => bout.players.filter((p) => p.side === side).map((p) => p.name).join(" & ");
    this.teams = [team(0), team(1)]; // two names go on two lines
    setText($("myName"), this.teams[bout.side].replace(" & ", "\n")); setText($("foeName"), this.teams[1 - bout.side].replace(" & ", "\n"));
    $("score").classList.toggle("pairs", bout.players.length > 2);
    for (const id of ["pick", "result", "banner"]) $(id).hidden = true;
  }
  stop() { this.bout = null; delete document.body.dataset.phase; for (const id of ["pick", "result", "banner"]) $(id).hidden = true; }

  /** Whoever wore the crown is down. */
  toppled(id) { const p = this.bout?.players[Number(id.slice(1))]; if (p) { this.flash = { title: "Crown toppled", detail: `${p.name} is down`, t: 1.8 }; this.sound.play("toppled"); } }

  #choose(n) {
    this.locked = true; this.onPick(n); this.sound.play("picked");
    [...$("cards").children].forEach((c, i) => { c.disabled = i !== n; c.classList.toggle("chosen", i === n); });
  }
  #banner(title, detail = "", small = false) {
    $("banner").classList.toggle("small", small);
    $("banner").hidden = !title; $("banner").children[0].hidden = title === " "; if (title) { setText($("banner").children[0], title); setText($("banner").children[1], detail); } }

  update(dt) {
    const b = this.bout; if (!b) return;
    const { m } = b, me = b.side, foe = 1 - me, names = b.players.map((p) => p.name), seat = (id) => Number(String(id).slice(1));
    [...document.querySelectorAll(".side.me i")].forEach((dot, i) => dot.classList.toggle("on", i >= WINS - m.score[me]));
    [...document.querySelectorAll(".side.foe i")].forEach((dot, i) => dot.classList.toggle("on", i < m.score[foe]));
    const closeAt = TIMES.close - (m.changes.includes("hurry") ? TIMES.hurry : 0), left = Math.ceil(closeAt - m.t), closing = !!zoneAt(m, b.world.yard.bell);
    setText($("clock"), m.phase !== "fight" ? "–" : closing ? "Closing" : String(left)); $("clock").classList.toggle("hot", closing);
    if (closing && !this.wasClosing) { this.sound.play("closing"); this.flash = { title: "Get to the bell", detail: "Outside the line you burn", t: 1.8 }; }
    if (m.bell.up && !this.wasUp && m.phase === "fight") { this.sound.play("bellUp"); if (m.round === 1 && m.bell.rung === 0) this.flash = { title: "The bell is up", detail: "Stand under it alone for health and energy", t: 2.4 }; }
    this.wasClosing = closing; this.wasUp = m.bell.up;

    const key = `${m.phase}:${m.round}`, fresh = key !== this.shown; this.shown = key;
    if (fresh) { document.body.dataset.phase = m.phase; $("pick").hidden = m.phase !== "pick"; $("result").hidden = m.phase !== "end"; this.flash = null; }
    if (m.phase === "ready") {
      const count = Math.ceil(TIMES.ready - m.t), last = m.changes.at(-1);
      if (count !== this.lastCount && count > 0) this.sound.play("tick"); this.lastCount = count;
      this.#banner(m.score[0] === WINS - 1 && m.score[1] === WINS - 1 ? "Last round" : `Round ${m.round}`, m.round > 1 && last ? `${this.chooser ?? "Nobody"} chose: ${CHANGES[last].name}` : m.changesOn ? "First to three" : "First to three. The yard won't change");
    } else if (m.phase === "fight") {
      if (fresh) { this.sound.play("fight"); this.flash = { title: "Fight", detail: "", t: 0.7 }; }
      if (this.flash && (this.flash.t -= dt) <= 0) this.flash = null;
      const ally = b.mine.dead && b.world.fighters.findIndex((f, i) => i !== b.me && f.team === 0 && !f.dead);
      if (!this.flash && ally !== false && ally >= 0) this.#banner(" ", `You're down. Watching ${names[ally]}`, true);
      else this.#banner(this.flash?.title, this.flash?.detail, !!this.flash?.detail);
    } else if (m.phase === "over") {
      const ko = b.lastKo, victim = ko && names[seat(ko.id)], killer = ko?.by && ko.by !== ko.id ? names[seat(ko.by)] : null;
      const how = m.winner === null ? "You took each other out" : ko ? (HOW[ko.cause] ?? ((k, v) => (k ? `${k} finished ${v} with ${ko.cause}` : `${v} is down`)))(killer, victim) : "";
      this.#banner(m.winner === null ? "Nobody's round" : m.winner === me ? "Your round" : `${this.teams[foe]}'s round`, how);
    } else if (m.phase === "pick") { this.#banner(""); this.#pick(fresh, m, me); }
    else { this.#banner(""); if (fresh) this.#result(b, m, me); }
  }

  #pick(fresh, m, me) {
    const mine = m.chooser === me; this.chooser = mine ? (this.bout.players.length > 2 ? "Your side" : "You") : this.teams[m.chooser];
    if (fresh) {
      this.locked = !mine;
      setText($("pick").querySelector("h2"), mine ? "Change the yard" : `${this.teams[1 - me]} ${this.bout.players.length > 2 ? "are" : "is"} changing the yard`);
      $("cards").replaceChildren(...m.options.map((id, i) => {
        const card = document.createElement("button"), title = document.createElement("b"), line = document.createElement("span");
        card.type = "button"; card.disabled = !mine; title.textContent = mine ? `${i + 1}. ${CHANGES[id].name}` : CHANGES[id].name; line.textContent = CHANGES[id].line;
        card.append(title, line); card.addEventListener("click", () => { if (!this.locked) this.#choose(i); }); return card;
      }));
    }
    const left = Math.max(0, Math.ceil(TIMES.pick - m.t));
    setText($("pickTime"), mine ? `Click one or press 1, 2 or 3. ${left} s left` : `${left} s left`);
  }

  #result(b, m, me) {
    const won = b.won, make = (tag, text) => { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; return el; };
    this.sound.play(won ? "won" : "lost");
    setText($("result").querySelector("h2"), won ? "You win" : `${this.teams[1 - me]} ${b.players.length > 2 ? "win" : "wins"}`);
    setText($("resultScore"), `Final score ${m.score[me]} to ${m.score[1 - me]}. ${b.players[best(b)].name === b.players[b.me].name && best(b) === b.me ? "You wear" : `${b.players[best(b)].name} wears`} the crown in a rematch`);
    const row = (tag, cells) => { const tr = make("tr"); tr.append(...cells.map((c) => make(tag, c))); return tr; };
    const order = b.players.map((p, i) => i).sort((x, y) => (b.players[x].side !== me) - (b.players[y].side !== me) || (y === b.me) - (x === b.me));
    $("result").querySelector("thead").replaceChildren(row("th", ["", "Damage", "Knockouts", "Slams", "Walls", "Pits"]));
    $("result").querySelector("tbody").replaceChildren(...order.map((i) => {
      const s = b.stats[i], tr = row("td", [`${b.players[i].name}, ${CHAMPIONS[b.players[i].champion].name}${b.players[i].bot === null ? "" : " (computer)"}`, s.damage, s.knockouts, s.slams, s.walls, s.drops]);
      tr.className = b.players[i].side === me ? "ours" : "theirs"; return tr;
    }));
    $("awards").replaceChildren(...awards(b.players, b.stats).map((a) => { const li = make("li"); li.append(make("b", a.title), make("span", a.name), make("small", a.line)); return li; }));
  }
}
