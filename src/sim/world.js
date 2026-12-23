// The whole fight as plain data, stepped 60 times a second. No rendering, input or network code here.
import { createYard, overVoid, toGround, wallContact } from "./yard.js";
import { CHAMPIONS, championOf, abilityOf } from "./champions.js";
import { RULES, emit, slam, pitDamage, gainEnergy, byId, burn } from "./combat.js";
import { BEHAVIOURS, stepBricks, stepDrops } from "./behaviours.js";

export const DT = 1 / 60;
const BUFFER = 0.2; // an early press still counts for this long
const IDLE = { mx: 0, mz: 0, ax: 0, az: 0, press: [], hold: false, cancel: false };

export function createWorld({ seed = 1, plan, yard, fighters = [], rules = {} } = {}) {
  const w = { rules: { respawn: true, slippery: false, bouncy: false, ...rules }, zone: null, tick: 0, time: 0, rng: seed >>> 0, nextId: 1, yard: yard ?? createYard(plan), fighters: [], bricks: [], drops: [], events: [] };
  for (const f of fighters) addFighter(w, f);
  return w;
}

export function addFighter(w, { id, champion, team, x, z }) {
  const f = {
    id, champion, team, spawn: { x, z }, x, z, y: 0, vx: 0, vz: 0, kx: 0, kz: 0, face: 0,
    hp: CHAMPIONS[champion].hp, energy: 0, cooldowns: {}, act: null, buffer: null, swings: 0,
    launched: false, wallPower: 0, launchedBy: null, air: false, fall: null,
    stun: 0, freeze: 0, shield: 0, dead: false, respawn: 0, burnt: 0, hold: 0, lastGroup: null, remote: false, brain: {},
  };
  w.fighters.push(f);
  return f;
}

export function random(w) {
  w.rng = (w.rng + 0x6d2b79f5) >>> 0;
  let t = w.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Can this ability start now, ignoring what the fighter is busy with? */
export function ready(f, id) {
  const a = championOf(f).abilities[id];
  return !!a && !(f.cooldowns[id] > 0) && f.energy >= (a.cost ?? 0);
}

export function step(w, inputs = {}) {
  w.tick++; w.time += DT; w.events = [];
  // Alternate who goes first, or the first fighter wins every tie.
  const order = w.tick % 2 ? w.fighters : [...w.fighters].reverse();
  for (const f of order) if (!f.remote) stepFighter(w, f, inputs[f.id] ?? IDLE);
  separate(w);
  stepBricks(w, DT);
  stepDrops(w, DT);
  crumble(w, DT);
  burn(w, DT);
  return w.events;
}

function stepFighter(w, f, input) {
  if (f.dead) { stepDead(w, f); return; }
  const def = championOf(f);

  // Presses are remembered even during hit-stop, so nothing you do feels swallowed.
  for (const slot of input.press) if (def.slots[slot]) f.buffer = { slot, t: BUFFER };
  if (input.hold && !f.buffer && !f.act) f.buffer = { slot: "primary", t: BUFFER };
  if (f.freeze > 0) { f.freeze -= DT; return; }

  for (const id in f.cooldowns) f.cooldowns[id] = Math.max(0, f.cooldowns[id] - DT);
  f.shield = Math.max(0, f.shield - DT);
  if (f.fall) { stepFall(w, f); return; }

  const adx = input.ax - f.x, adz = input.az - f.z, ad = Math.hypot(adx, adz);
  const aim = ad > 0.05 ? { dx: adx / ad, dz: adz / ad } : { dx: Math.sin(f.face), dz: Math.cos(f.face) };

  if (f.launched) {
    if (Math.hypot(f.kx, f.kz) < RULES.launchEnd) { f.launched = false; f.launchedBy = null; }
  } else if (f.stun > 0) f.stun = Math.max(0, f.stun - DT);
  const helpless = f.launched || f.stun > 0;

  if (!helpless) {
    if (f.act) {
      if (input.cancel && f.act.phase === "windup") {
        f.cooldowns[f.act.id] = 0.4; f.act = null; f.buffer = null;
        emit(w, "cancelled", { id: f.id });
      } else stepAct(w, f, aim, input);
    }
    if (!f.act && f.buffer) tryStart(w, f, aim, input);
  } else f.act = null;
  if (f.buffer && (f.buffer.t -= DT) <= 0) f.buffer = null;

  const steered = !f.act || f.act.phase !== "active";
  if (!helpless && steered) f.face = Math.atan2(aim.dx, aim.dz);

  move(w, f, def, input, helpless);
}

function tryStart(w, f, aim, input) {
  const id = championOf(f).slots[f.buffer.slot];
  if (!ready(f, id)) { emit(w, "notReady", { id: f.id, ability: id }); if (f.buffer.slot !== "secondary" && f.buffer.slot !== "dash") f.buffer = null; return; }
  f.buffer = null;
  f.act = { id, phase: "windup", t: 0, ...aim, tx: input.ax, tz: input.az, flip: f.swings++ % 2 === 1 };
  emit(w, "cast", { id: f.id, ability: id });
  if (championOf(f).abilities[id].windup === 0) stepAct(w, f, aim, input);
}

function stepAct(w, f, aim, input) {
  const act = f.act, a = abilityOf(f), kind = BEHAVIOURS[a.kind];
  act.t += DT;
  if (act.phase === "windup") {
    Object.assign(act, aim, { tx: input.ax, tz: input.az });
    if (act.t < a.windup) return;
    act.phase = "active"; act.t = 0;
    f.cooldowns[act.id] = a.cooldown;
    f.energy -= a.cost ?? 0;
    emit(w, "release", { id: f.id, ability: act.id, x: f.x, z: f.z, dx: act.dx, dz: act.dz, tx: act.tx, tz: act.tz });
    kind.release?.(w, f, a);
  } else if (act.phase === "active") {
    kind.during?.(w, f, a);
    if (f.act !== act || act.phase !== "active" || act.t < a.active) return;
    act.phase = "recover"; act.t = 0;
    kind.finish?.(w, f, a);
  } else if (act.t >= a.recover) f.act = null;
}

function move(w, f, def, input, helpless) {
  const a = abilityOf(f);
  const charging = a?.kind === "charge" && f.act.phase === "active";
  if (!charging) {
    const len = Math.hypot(input.mx, input.mz);
    const slow = a ? (f.act.phase === "recover" ? Math.max(a.move, 0.75) : a.move) : 1;
    const speed = helpless || f.air ? 0 : def.speed * slow;
    const wantX = len > 0 ? input.mx / Math.max(1, len) * speed : 0, wantZ = len > 0 ? input.mz / Math.max(1, len) * speed : 0;
    const grip = 1 - Math.exp((w.rules.slippery ? -5 : -24) * DT);
    f.vx += (wantX - f.vx) * grip; f.vz += (wantZ - f.vz) * grip;
  }
  if (f.air) return;

  f.x += (f.vx + f.kx) * DT; f.z += (f.vz + f.kz) * DT;
  slowKnock(w, f);
  hitWalls(w, f, def);

  // Only a launch can put you in a pit. Your own feet stop at the edge.
  if (f.launched) {
    if (overVoid(w.yard, f.x, f.z)) startFall(w, f);
  } else Object.assign(f, toGround(w.yard, f.x, f.z, 0.1));
}

function slowKnock(w, f) {
  const k = Math.hypot(f.kx, f.kz);
  if (k === 0) return;
  const left = Math.max(0, k - (f.launched ? RULES.launchDrag : RULES.knockDrag) * (w.rules.slippery ? 0.6 : 1) * DT) / k;
  f.kx *= left; f.kz *= left;
}

function hitWalls(w, f, def) {
  for (const wall of w.yard.walls) {
    if (wall.hp <= 0) continue;
    const c = wallContact(wall, f.x, f.z, def.radius);
    if (!c) continue;
    const into = -(f.kx * c.nx + f.kz * c.nz);
    if (f.launched && !f.dead && into > RULES.slamSpeed) {
      const through = slam(w, f, wall, into, f.x - c.nx * def.radius, f.z - c.nz * def.radius);
      if (through) { f.kx *= RULES.smashKeep; f.kz *= RULES.smashKeep; continue; }
      if (w.rules.bouncy && into > 10) { // rubber walls throw you back instead of stopping you
        f.kx += c.nx * into * 1.85; f.kz += c.nz * into * 1.85; f.stun = 0;
      } else { f.kx = c.nx * 3; f.kz = c.nz * 3; f.launched = false; } // a small bounce, then stunned
    } else if (into > 0) { f.kx += c.nx * into; f.kz += c.nz * into; }
    f.x += c.nx * c.depth; f.z += c.nz * c.depth;
  }
}

function startFall(w, f) {
  f.fall = { t: 0, pit: w.yard.pits.findIndex((p) => Math.hypot(f.x - p.x, f.z - p.z) < p.r) }; f.act = null; f.buffer = null; f.stun = 0;
  gainEnergy(byId(w, f.launchedBy), RULES.pitEnergy);
  emit(w, "fall", { id: f.id, by: f.launchedBy, x: f.x, z: f.z });
}

function stepFall(w, f) {
  f.fall.t += DT;
  f.x += f.kx * DT; f.z += f.kz * DT;
  f.kx *= 0.93; f.kz *= 0.93;
  const pit = w.yard.pits[f.fall.pit];
  if (pit) { // hit the far side and drop, rather than sliding out over the rim
    const dx = f.x - pit.x, dz = f.z - pit.z, d = Math.hypot(dx, dz), most = pit.r - championOf(f).radius;
    if (d > most) { f.x = pit.x + dx / d * most; f.z = pit.z + dz / d * most; }
  }
  if (f.fall.t < RULES.fallTime) return;
  pitDamage(w, f);
  f.fall = null; f.launched = false; f.launchedBy = null; f.kx = f.kz = 0;
  if (f.dead) return;
  Object.assign(f, toGround(w.yard, f.x, f.z, 1.3));
  f.shield = RULES.climbShield;
  emit(w, "climb", { id: f.id, x: f.x, z: f.z });
}

function stepDead(w, f) {
  if (f.freeze > 0) f.freeze -= DT;
  else {
    f.x += f.kx * DT; f.z += f.kz * DT;
    slowKnock(w, f);
    hitWalls(w, f, championOf(f));
  }
  f.respawn -= DT;
  if (f.respawn > 0 || !w.rules.respawn) return;
  Object.assign(f, {
    ...toGround(w.yard, f.spawn.x, f.spawn.z, 1.3), y: 0, vx: 0, vz: 0, kx: 0, kz: 0, hp: championOf(f).hp, act: null, buffer: null, cooldowns: {},
    launched: false, launchedBy: null, air: false, fall: null, stun: 0, freeze: 0, dead: false, shield: RULES.climbShield,
  });
  emit(w, "spawn", { id: f.id, x: f.x, z: f.z });
}

/** Built walls don't last. */
function crumble(w, dt) {
  if (!w.yard.walls.some((x) => x.built)) return;
  w.yard.walls = w.yard.walls.filter((x) => {
    if (!x.built) return true;
    x.left -= dt;
    if (x.hp > 0 && x.left > 0) return true;
    if (x.hp > 0) emit(w, "crumbles", { wall: x.id, x: (x.ax + x.bx) / 2, z: (x.az + x.bz) / 2 });
    return false;
  });
}

/** Living bodies can't overlap. Launched ones pass, so a launch never gets stuck on someone. */
function separate(w) {
  const solid = w.fighters.filter((f) => !f.dead && !f.fall && !f.air && !f.launched);
  for (let i = 0; i < solid.length; i++) for (let k = i + 1; k < solid.length; k++) {
    const a = solid[i], b = solid[k], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    const overlap = championOf(a).radius + championOf(b).radius - d;
    if (overlap <= 0) continue;
    const ux = d > 1e-6 ? dx / d : 1, uz = d > 1e-6 ? dz / d : 0;
    if (!a.remote) Object.assign(a, toGround(w.yard, a.x - ux * overlap / 2, a.z - uz * overlap / 2, 0.1));
    if (!b.remote) Object.assign(b, toGround(w.yard, b.x + ux * overlap / 2, b.z + uz * overlap / 2, 0.1));
  }
}
