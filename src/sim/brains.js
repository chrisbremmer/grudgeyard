// Computer-controlled fighters. Each returns the same input a player would send.
import { random, ready } from "./world.js";
import { enemies, bracing } from "./combat.js";
import { abilityOf, championOf } from "./champions.js";
import { overVoid, wallContact } from "./yard.js";

const still = (f) => ({ mx: 0, mz: 0, ax: f.x + Math.sin(f.face), az: f.z + Math.cos(f.face), press: [], hold: false, cancel: false });
const nearest = (w, f) => enemies(w, f).sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z))[0];

/** The practice dummy. mode: "stand", "stroll" or "throw". */
export function dummyBrain(w, f, mode) {
  const input = still(f), foe = nearest(w, f), b = f.brain;
  if (foe) { input.ax = foe.x; input.az = foe.z; }
  if (mode === "stand") return input;
  if (!(b.until > w.time)) {
    b.until = w.time + 1.2 + random(w) * 1.6;
    const angle = random(w) * Math.PI * 2;
    // Drift back towards the middle so it never sulks in a corner.
    b.mx = Math.cos(angle) - f.x / 13; b.mz = Math.sin(angle) - f.z / 8;
    b.rest = random(w) < 0.3;
  }
  if (!b.rest) { input.mx = b.mx; input.mz = b.mz; }
  if (mode === "throw" && foe && !foe.fall && !f.act && ready(f, "brick")) input.press.push("primary");
  return input;
}

/** How the computer plays at each level. `delay` is reaction time and `rest` is how long it dawdles between attacks, in seconds. */
export const LEVELS = {
  easy: { name: "Easy", skill: 0.1 }, normal: { name: "Normal", skill: 0.35 }, hard: { name: "Hard", skill: 1 },
};
const habits = (skill) => ({ delay: 0.5 - 0.32 * skill, rest: Math.max(0, 0.95 - 1.05 * skill), miss: 1.9 * (1 - skill) ** 1.2 + 0.12, plan: skill < 0.25 ? 0 : skill, guard: 0.1 + 0.75 * skill, dodge: 0.08 + 0.35 * skill });

/** What a launch from here in this direction would hit: 1 for a drop, about 0.7 for a wall, 0 for open floor. */
export function launchValue(w, x, z, dx, dz, reach) {
  for (let d = 0.8; d <= reach; d += 0.8) {
    const px = x + dx * d, pz = z + dz * d;
    for (const wall of w.yard.walls) if (wall.hp > 0 && wallContact(wall, px, pz, 0.5)) return 0.75 - 0.3 * d / reach;
    if (overVoid(w.yard, px, pz)) return 1 - 0.2 * d / reach;
  }
  return 0;
}

/** Every fighter shares one brain. Their `ai` data says how far away they like to be and what their moves are for. */
export function think(w, f, skill = 0.45) {
  const input = still(f), foe = pickTarget(w, f), b = f.brain, def = championOf(f), { ai, slots, abilities } = def, h = habits(skill);
  if (!foe) return input;
  const dx = foe.x - f.x, dz = foe.z - f.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
  const launcher = abilities[slots.secondary], sign = launcher.pull ? -1 : 1, ranged = ["throw", "scatter"].includes(launcher.kind);

  if (!(b.until > w.time)) {
    b.until = w.time + 0.28 + random(w) * 0.4;
    b.side = random(w) < 0.3 ? -(b.side ?? 1) : b.side ?? 1;
    b.off = (random(w) + random(w) - 1) * h.miss; b.early = (random(w) - 0.5) * (1 - skill);
    b.roll = random(w); b.bold = random(w);
    b.spot = h.plan ? bestSpot(w, f, foe, ai, sign, launcher, h.plan) : null;
  }

  // Aim where they're going to be.
  const speed = abilities[slots.primary].speed ?? 60, lead = d / speed * Math.min(1, skill * 1.15 + b.early);
  // Judge their general direction, not every twitch, or a zigzag beats perfect aim.
  b.vx = (b.vx ?? 0) + (foe.vx - (b.vx ?? 0)) * 0.05; b.vz = (b.vz ?? 0) + (foe.vz - (b.vz ?? 0)) * 0.05;
  input.ax = foe.x + b.vx * lead - uz * b.off * Math.min(1, d / 5); input.az = foe.z + b.vz * lead + ux * b.off * Math.min(1, d / 5);

  // Move: towards a spot that lines up a launch, or just hold a good distance and circle.
  if (b.spot && launchReady(f, slots) && d < ai.far + 4) { input.mx = b.spot.x - f.x; input.mz = b.spot.z - f.z; if (Math.hypot(input.mx, input.mz) < 0.5) { input.mx = -uz * b.side * 0.5; input.mz = ux * b.side * 0.5; } }
  else { const gap = d < ai.near ? -1 : d > ai.far ? 1 : 0; input.mx = ux * gap - uz * b.side * 0.75 - f.x / 17; input.mz = uz * gap + ux * b.side * 0.75 - f.z / 10; }
  const len = Math.hypot(input.mx, input.mz); if (len > 1) { input.mx /= len; input.mz /= len; }
  if (foe.fall || foe.shield > 0.25) { if (d < 4) { input.mx = -ux; input.mz = -uz; } return input; }

  // Baited into nothing: drop a wind-up when they start blocking.
  if (f.act) { if (skill > 0.7 && bracing(foe) && f.act.phase === "windup" && !ranged && foe.act.t > h.delay * 0.7 && b.roll < 0.6) input.cancel = true; return input; }

  // Defend, but only against things there was time to notice.
  const danger = incoming(w, f, h.delay);
  if (danger && b.answered !== danger.key) {
    b.answered = danger.key;
    const r = random(w);
    if (ai.guard === "block" && r < h.guard && ready(f, slots.guard) && danger.blockable && danger.soon) { input.press.push("guard"); return input; }
    if (ai.guard === "wall" && r < h.guard && ready(f, slots.guard) && danger.ranged) { input.ax = f.x + danger.dx; input.az = f.z + danger.dz; input.press.push("guard"); return input; }
    if (ai.guard === "push" && r < h.guard && ready(f, slots.guard) && d < 2.6) { input.press.push("guard"); return input; }
    if (r < h.guard + h.dodge && ready(f, slots.dash)) { const s = b.side; input.ax = f.x - danger.dz * 4 * s - danger.dx; input.az = f.z + danger.dx * 4 * s - danger.dz; input.press.push("dash"); return input; }
    b.sway = r < h.dodge + h.guard ? { until: w.time + 0.35, x: -danger.dz * b.side, z: danger.dx * b.side } : null;
  }
  if (b.sway?.until > w.time) { input.mx = b.sway.x; input.mz = b.sway.z; }

  if (bracing(foe) && foe.act.t > h.delay * 0.6 && skill > 0.2) { if (d < 4) { input.mx = -ux; input.mz = -uz; } return input; }
  if (b.rest > w.time) return input;

  const busy = foe.act?.phase === "recover" || foe.act?.phase === "windup" || foe.stun > 0;
  const worth = launchValue(w, foe.x, foe.z, ux * sign, uz * sign, launcher.launch ** 2 / 52), strong = launchValue(w, foe.x, foe.z, ux * sign, uz * sign, 14);
  const picky = h.plan * (busy ? 0.1 : 0.3);
  // Dawdle in proportion to the attack, so quick jabs stay quick.
  const press = (slot) => { const a = abilities[slots[slot]]; input.press.push(slot); b.rest = w.time + h.rest * (0.5 + random(w)) * Math.min(1.3, (a.windup + a.active + a.recover) / 0.55); return input; };
  if (d < ai.ultimate && ready(f, slots.ultimate) && (busy || b.bold > 0.35 + skill * 0.25)) return press("ultimate");
  b.save ??= random(w) < 0.45; // some rounds, hold out for the big one
  const saving = b.save && f.energy < 100;
  if (d < (ai.power ?? ai.launch) && ready(f, slots.power) && !saving && strong >= picky && b.bold > 0.3) return press("power");
  if (d < ai.launch && ready(f, slots.secondary) && worth >= picky && b.bold > 0.2) return press("secondary");
  if (ai.guard === "push" && d < 2.4 && ready(f, slots.guard) && b.bold < 0.25 + skill * 0.5) return press("guard");
  if (ai.guard === "wall" && ready(f, slots.guard) && d < 3.4 && b.bold < 0.3 + skill * 0.3) return press("guard");
  if (ai.dash !== "escape" && d > ai.reach + 1 && d < 8 && ready(f, slots.dash) && b.bold > 0.7) return press("dash");
  if (ai.dash !== "engage" && d < ai.near * 0.45 && ai.near > 2 && ready(f, slots.dash) && b.bold > 0.4) { input.ax = f.x - dx * 3 - dz * b.side; input.az = f.z - dz * 3 + dx * b.side; return press("dash"); }
  if (d < ai.reach) return press("primary");
  return input;
}

const launchReady = (f, slots) => ready(f, slots.secondary) || ready(f, slots.power);

/** Closest, with a nudge towards whoever is nearly out. */
function pickTarget(w, f) {
  let best = null, least = Infinity;
  for (const o of enemies(w, f)) { const cost = Math.hypot(o.x - f.x, o.z - f.z) + o.hp / championOf(o).hp * 3 + (o.fall ? 4 : 0) - (f.brain.target === o.id ? 1.5 : 0); if (cost < least) { least = cost; best = o; } }
  f.brain.target = best?.id;
  return best;
}

/** Where to stand so a launch sends them somewhere bad. */
function bestSpot(w, f, foe, ai, sign, launcher, plan) {
  const range = Math.min(ai.launch * 0.8, (ai.near + ai.far) / 2 + 0.3), reach = launcher.launch ** 2 / 52;
  let best = null, top = -Infinity;
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, sx = Math.sin(a), sz = Math.cos(a), x = foe.x - sx * range, z = foe.z - sz * range;
    if (overVoid(w.yard, x, z) || Math.abs(x) > 12.2 || Math.abs(z) > 7.2) continue;
    // Good for me, minus how good my own spot is for them, minus the walk.
    const score = launchValue(w, foe.x, foe.z, sx * sign, sz * sign, reach) * plan * 6 - launchValue(w, x, z, -sx, -sz, 6) * plan * 1.5 - Math.hypot(x - f.x, z - f.z) * 0.55;
    if (score > top) { top = score; best = { x, z }; }
  }
  return best;
}

/** The most pressing attack that has been visible for at least `delay` seconds. */
function incoming(w, f, delay) {
  for (const o of enemies(w, f)) {
    const a = abilityOf(o); if (!a || o.act.phase !== "windup" || o.act.t < Math.min(delay, a.windup - 0.03) || a.windup < delay * 0.8) continue;
    const dx = o.x - f.x, dz = o.z - f.z, d = Math.hypot(dx, dz) || 1, facing = -(Math.sin(o.face) * dx + Math.cos(o.face) * dz) / d;
    const reach = a.range ? a.range + 1 : a.speed ? a.speed * a.active + a.reach + 0.8 : (a.radius ?? 2) + 1;
    if (d < reach && facing > 0.75) return { key: `${o.id}${o.swings}`, dx: dx / d, dz: dz / d, ranged: ["throw", "scatter"].includes(a.kind), blockable: !["bellDrop", "fireLine", "box"].includes(a.kind), soon: a.windup - o.act.t < 0.3 && d < 6 };
  }
  for (const p of w.bricks) {
    if (p.team === f.team) continue;
    const dx = p.x - f.x, dz = p.z - f.z, d = Math.hypot(dx, dz) || 1;
    if (d < 5 && -(p.dx * dx + p.dz * dz) / d > 0.96 && d / p.speed > 0.05) return { key: `b${p.id}`, dx: dx / d, dz: dz / d, ranged: true, blockable: true, soon: d / p.speed < 0.35 };
  }
  return null;
}

/** The brain for a fighter, plus what everyone should know: go for the bell, and stay inside the closing line. */
export function brainFor(f) {
  return championOf(f).ai && ((w, me, skill) => {
    const input = think(w, me, skill), towards = (x, z) => { const d = Math.hypot(x - me.x, z - me.z) || 1; input.mx = (x - me.x) / d; input.mz = (z - me.z) / d; };
    const { zone } = w, { bell } = w.yard;
    if (zone && ((me.x - zone.x) / zone.rx) ** 2 + ((me.z - zone.z) / zone.rz) ** 2 > 0.6) towards(zone.x, zone.z);
    else if (w.bellUp && me.brain.bold > 0.45 && Math.hypot(me.x - bell.x, me.z - bell.z) > 1) towards(bell.x, bell.z);
    return input;
  });
}
