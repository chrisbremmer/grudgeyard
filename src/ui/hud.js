// The heads-up display: ability row, health and energy, plus bars and numbers drawn above fighters.
import { CHAMPIONS, championOf, abilityOf } from "../sim/champions.js";
import { keyLabel } from "../input/controls.js";
import { COLORS } from "../render/toon.js";

const $ = (id) => document.getElementById(id);
const ICONS = {
  toll: '<path d="M8 34a18 18 0 0 1 27-22"/><path d="m35 12 5 9M35 12l-10 1"/><path d="M16 35a11 11 0 0 1 14-14"/>',
  ringOut: '<path d="M6 24h22M20 15l9 9-9 9"/><path d="M38 8v32M34 14l4 3M34 34l4-4M42 24h-4"/>',
  smashOut: '<path d="M4 24h30M25 13l11 11-11 11"/><path d="M36 6v9M36 33v9M42 12l-3 5M43 36l-4-5"/>',
  heave: '<path d="M7 36c4-26 26-28 32-6"/><path d="m31 27 8 5 4-9"/><path d="M29 41h16"/>',
  brace: '<path d="M24 6c9 0 10 9 11 18 1 6 5 8 5 12H8c0-4 4-6 5-12 1-9 2-18 11-18Z"/><path d="M20 41h8"/>',
  ember: '<path d="M26 8c1 8 11 10 11 20a12 12 0 0 1-24 0c0-6 4-8 5-13 3 2 4 4 4 7 3-3 5-8 4-14Z"/>',
  yank: '<path d="M42 8 22 28"/><path d="M27 23c5 6 3 16-7 16-8 0-12-7-9-13"/><path d="m7 30 4-5 5 4"/>',
  longYank: '<path d="M44 6 24 26"/><path d="M29 21c5 6 3 16-7 16-8 0-12-7-9-13"/><path d="m9 28 4-5 5 4"/><path d="M5 8v14M12 5v10M30 42h12"/>',
  flicker: '<path d="M32 9c1 6 8 9 8 17a9 9 0 0 1-18 0c0-5 3-6 4-10 2 1 3 3 3 5 2-2 4-6 3-12Z"/><path d="M4 18h11M8 27h8M3 36h14"/>',
  flare: '<circle cx="24" cy="24" r="8"/><path d="M24 4v7M24 37v7M4 24h7M37 24h7M10 10l5 5M33 33l5 5M38 10l-5 5M15 33l-5 5"/>',
  wildfire: '<path d="M10 22c1 5 5 6 5 12a6 6 0 0 1-12 0c0-5 5-6 7-12ZM25 13c1 7 7 10 7 18a8 8 0 0 1-16 0c0-8 7-10 9-18ZM39 22c1 5 6 6 6 12a6 6 0 0 1-12 0c0-5 4-6 6-12Z"/><path d="M5 45h38"/>',
  nip: '<path d="M8 40 34 14M34 14l6-6 1 8-7 5"/><path d="M6 34l8 8"/><path d="M30 34c5-1 9-4 11-9"/>',
  crossStitch: '<path d="M5 40 41 8M41 8l-3 11M41 8l-11 2"/><path d="m9 12 6 6M15 12l-6 6M33 30l6 6M39 30l-6 6"/>',
  runThrough: '<path d="M3 24h40M43 24l-10-9M43 24l-10 9"/><circle cx="20" cy="24" r="9"/>',
  slip: '<path d="M8 14h15M5 24h20M8 34h15"/><path d="m29 12 12 12-12 12"/>',
  riposte: '<path d="M10 42 38 14M38 42 10 14"/><path d="m34 6 8 0 0 8M6 14V6h8"/><path d="M6 36l6 6M42 36l-6 6"/>',
  ribbons: '<path d="M24 24c0-7 10-7 10 1s-9 13-17 9S6 17 14 10s23-5 27 6"/><path d="m44 9-3 8-8-3"/>',
  rubble: '<path d="m10 30 5-7 8 2 1 8-6 5-7-2ZM27 16l6-5 7 4-1 8-8 1ZM32 34l5-4 5 3-1 6-6 1Z"/>',
  shove: '<path d="M6 40c2-16 12-24 22-24-4 5-3 10 2 12 5 1 9-1 11-4 2 8-1 16-7 16Z"/><path d="M34 8h9M38 14h6"/>',
  landslide: '<path d="M4 42C6 22 18 10 32 10c-5 7-3 14 4 16 4 1 7 0 9-2 1 10-3 18-9 18Z"/><path d="m14 32 5 4M24 24l4 6"/>',
  barrow: '<path d="M4 14h6l7 18h20l6-14H12"/><circle cx="26" cy="38" r="5"/>',
  raise: '<path d="M6 42h36M9 42V26h30v16M9 34h30M24 26v8M16 34v8M32 34v8"/><path d="M24 20V6M17 12l7-7 7 7"/>',
  boxedIn: '<path d="M8 8h32v32H8Z"/><path d="M8 18h32M8 30h32M24 8v10M24 30v10M16 18v12M32 18v12"/>',
  lastCall: '<path d="M24 15c6 0 7 5 8 11 0 4 4 5 4 8H12c0-3 4-4 4-8 1-6 2-11 8-11Z"/><path d="M14 4v6M24 3v7M34 4v6M8 42h32"/>',
};
const SLOTS = ["primary", "secondary", "dash", "guard", "power", "ultimate"];

export class Hud {
  constructor() {
    this.canvas = $("marks"); this.pen = this.canvas.getContext("2d");
    this.numbers = []; this.bars = new Map(); this.wasReady = {};
    this.setChampion("knell");
  }

  setChampion(champion, again = false) {
    if (champion === this.champion && !again) return;
    this.champion = champion; this.wasReady = {};
    const def = CHAMPIONS[champion];
    $("footer").setAttribute("aria-label", `${def.name}'s abilities`);
    $("abilities").innerHTML = SLOTS.map((slot) => {
      const id = def.slots[slot];
      return `<li class="${slot}" data-ability="${id}" title="${def.abilities[id].name}"><div class="icon"><svg viewBox="0 0 48 48">${ICONS[id]}</svg><s></s><b></b></div><kbd>${keyLabel(slot)}</kbd></li>`;
    }).join("");
    this.items = [...document.querySelectorAll("#abilities li")].map((li) => ({ li, id: li.dataset.ability, shade: li.querySelector("s"), text: li.querySelector("b") }));
  }

  resize(stage) {
    const ratio = Math.min(devicePixelRatio, 2);
    this.canvas.width = stage.width * ratio; this.canvas.height = stage.height * ratio;
    this.pen.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  number(x, z, text, { size = 26, color = "#fff4e4", y = 2 } = {}) { this.numbers.push({ x: x + (Math.random() - 0.5) * 0.5, z, y, text, size, color, t: 0 }); }

  /** Returns names of abilities that just came off cooldown. */
  update(me, dt) {
    const def = championOf(me), hp = me.hp / def.hp, fresh = [];
    $("health").style.transform = $("lag").style.transform = `scaleX(${hp})`;
    $("healthText").textContent = Math.ceil(Math.max(0, me.hp));
    $("energy").style.transform = `scaleX(${me.energy / 100})`;
    for (const item of this.items) {
      const a = def.abilities[item.id], left = me.cooldowns[item.id] ?? 0, short = me.energy < (a.cost ?? 0), ready = left <= 0 && !short;
      item.shade.style.transform = `scaleY(${a.cooldown > 0 ? Math.min(1, left / a.cooldown) : 0})`;
      item.text.textContent = left > 0.05 ? (left > 1 ? Math.ceil(left) : left.toFixed(1)) : "";
      item.li.classList.toggle("short", short); item.li.classList.toggle("used", me.act?.id === item.id);
      if (ready && this.wasReady[item.id] === false) { fresh.push(item.id); item.li.classList.remove("pop"); void item.li.offsetWidth; item.li.classList.add("pop"); }
      this.wasReady[item.id] = ready;
    }
    return fresh;
  }

  /** names: shown above fighters in 2v2, in the order they were added. */
  draw(world, view, dt, show, names = null) {
    const c = this.pen, st = view.stage;
    c.clearRect(0, 0, st.width, st.height);
    c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round";
    if (show) {
      const w = names ? 62 : 74, h = names ? 9 : 11, tall = names ? 32 : 0;
      const tags = world.fighters.flatMap((f, i) => { const at = f.dead ? null : view.above(f.id); return at ? [{ f, i, x: at.x, y: at.y }] : []; }).sort((a, b) => b.y - a.y);
      // In a scrum, stack the tags upwards instead of on top of each other.
      if (names) tags.forEach((t, k) => { for (const o of tags.slice(0, k)) if (Math.abs(o.x - t.x) < w + 14 && o.y - t.y < tall) t.y = o.y - tall; });
      for (const { f, i, x: mid, y } of tags) {
        const share = f.hp / championOf(f).hp, x = mid - w / 2;
        const lag = this.bars.get(f.id) ?? share, next = Math.max(share, lag - dt * 0.6); this.bars.set(f.id, next);
        c.fillStyle = "#1d1113"; c.fillRect(x - 3, y - 3, w + 6, h + 6);
        c.fillStyle = "#fff4e4"; c.fillRect(x, y, w * next, h);
        c.fillStyle = COLORS.bars[f.team]; c.fillRect(x, y, w * share, h);
        if (names) { c.font = "700 14px Rubik, sans-serif"; c.lineWidth = 5; c.strokeStyle = "#1d1113"; c.strokeText(names[i], mid, y - 12); c.fillStyle = COLORS.text[f.team]; c.fillText(names[i], mid, y - 12); }
        const a = abilityOf(f);
        if (a && f.act.phase === "windup" && a.windup > 0.4) { c.fillStyle = "#1d1113"; c.fillRect(x - 3, y + h + 3, w + 6, 9); c.fillStyle = "#fff4e4"; c.fillRect(x, y + h + 4, w * Math.min(1, f.act.t / a.windup), 5); }
      }
    }
    this.numbers = this.numbers.filter((n) => (n.t += dt) < 0.85);
    for (const n of this.numbers) {
      const k = n.t / 0.85, at = st.toScreen(n.x, n.y + 1.5 * (1 - (1 - k) ** 3), n.z), grow = n.t < 0.09 ? 1.5 - n.t / 0.18 : 1;
      c.globalAlpha = k > 0.65 ? (1 - k) / 0.35 : 1;
      c.font = `400 ${n.size * grow}px "Bowlby One", Impact, sans-serif`;
      c.lineWidth = n.size * 0.26; c.strokeStyle = "#1d1113"; c.strokeText(n.text, at.x, at.y); c.fillStyle = n.color; c.fillText(n.text, at.x, at.y);
    }
    c.globalAlpha = 1;
  }
}
