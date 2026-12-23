// The heads-up display: ability row, health and energy, plus bars and numbers drawn above fighters.
import { CHAMPIONS, championOf, abilityOf } from "../sim/champions.js";
import { keyLabel } from "../input/controls.js";

const $ = (id) => document.getElementById(id);
const ICONS = {
  toll: '<path d="M8 34a18 18 0 0 1 27-22"/><path d="m35 12 5 9M35 12l-10 1"/><path d="M16 35a11 11 0 0 1 14-14"/>',
  ringOut: '<path d="M6 24h22M20 15l9 9-9 9"/><path d="M38 8v32M34 14l4 3M34 34l4-4M42 24h-4"/>',
  smashOut: '<path d="M4 24h30M25 13l11 11-11 11"/><path d="M36 6v9M36 33v9M42 12l-3 5M43 36l-4-5"/>',
  heave: '<path d="M7 36c4-26 26-28 32-6"/><path d="m31 27 8 5 4-9"/><path d="M29 41h16"/>',
  brace: '<path d="M24 6c9 0 10 9 11 18 1 6 5 8 5 12H8c0-4 4-6 5-12 1-9 2-18 11-18Z"/><path d="M20 41h8"/>',
  lastCall: '<path d="M24 15c6 0 7 5 8 11 0 4 4 5 4 8H12c0-3 4-4 4-8 1-6 2-11 8-11Z"/><path d="M14 4v6M24 3v7M34 4v6M8 42h32"/>',
};
const SLOTS = ["primary", "secondary", "dash", "guard", "power", "ultimate"];

export class Hud {
  constructor() {
    this.canvas = $("marks"); this.pen = this.canvas.getContext("2d");
    this.numbers = []; this.bars = new Map(); this.wasReady = {};
    const def = CHAMPIONS.knell;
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
    $("healthText").textContent = Math.ceil(me.hp);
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

  draw(world, view, dt, show) {
    const c = this.pen, st = view.stage;
    c.clearRect(0, 0, st.width, st.height);
    c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round";
    if (show) for (const f of world.fighters) {
      const at = view.above(f.id); if (!at || f.dead) continue;
      const share = f.hp / championOf(f).hp, w = 74, h = 11, x = at.x - w / 2, y = at.y;
      const lag = this.bars.get(f.id) ?? share, next = Math.max(share, lag - dt * 0.6); this.bars.set(f.id, next);
      c.fillStyle = "#1d1113"; c.fillRect(x - 3, y - 3, w + 6, h + 6);
      c.fillStyle = "#fff4e4"; c.fillRect(x, y, w * next, h);
      c.fillStyle = f.team === 0 ? "#17a398" : "#ffe03d"; c.fillRect(x, y, w * share, h);
      const a = abilityOf(f);
      if (a && f.act.phase === "windup" && a.windup > 0.4) { c.fillStyle = "#1d1113"; c.fillRect(x - 3, y + 14, w + 6, 9); c.fillStyle = "#fff4e4"; c.fillRect(x, y + 15, w * Math.min(1, f.act.t / a.windup), 5); }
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
