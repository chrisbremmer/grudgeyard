// Everything that hurts, launches or breaks something goes through here.
import { abilityOf, braceOf } from "./champions.js";

export const RULES = {
  slamSpeed: 7,        // slower than this into a wall is just a bump
  slamDamage: 8, slamPerSpeed: 0.3, slamStun: 0.6,
  smashKeep: 0.72,     // speed kept when you go through a wall instead of stopping at it
  pitDamage: 20, fallTime: 0.75, climbShield: 0.8,
  launchDrag: 26, knockDrag: 32, launchEnd: 4,
  slamEnergy: 12, pitEnergy: 12,
  respawn: 1.8,
};

export const emit = (w, type, data) => w.events.push({ type, ...data });
export const enemies = (w, f) => w.fighters.filter((o) => o.team !== f.team && !o.dead);
export const byId = (w, id) => w.fighters.find((f) => f.id === id);
export const bracing = (f) => f.act?.phase === "active" && abilityOf(f)?.kind === "brace";
/** A remote fighter's own computer keeps its energy and health, so nothing here may change them. */
export const gainEnergy = (f, n) => { if (f && !f.remote) f.energy = Math.min(100, f.energy + n); };

function hurt(w, f, amount, cause, by) {
  f.hp = Math.max(0, f.hp - amount);
  if (f.hp > 0 || f.dead) return;
  f.dead = true; f.act = null; f.buffer = null; f.respawn = RULES.respawn;
  emit(w, "ko", { id: f.id, x: f.x, z: f.z, cause, by });
}

/**
 * Try to hit a fighter. `hit` has: by, ability, dx, dz (unit direction), and optionally unblockable.
 * Returns "miss", "braced" or "hit".
 */
export function strike(w, target, hit) {
  const a = hit.ability, attacker = byId(w, hit.by);
  if (target.dead || target.fall || target.air || target.shield > 0) return "miss";
  if (a.group && target.lastGroup === a.group) return "miss"; // one cast hits a fighter once
  if (attacker?.act && !hit.ranged && !hit.unblockable) (attacker.act.struck ??= []).push(target.id);
  if (target.remote) return foresee(w, target, attacker, hit);
  if (a.group) target.lastGroup = a.group;
  if (!hit.unblockable && bracing(target)) { counter(w, target, attacker, hit); return "braced"; }

  if (a.pull) hit = { ...hit, dx: -hit.dx, dz: -hit.dz };
  if (a.launch) {
    target.kx = hit.dx * a.launch; target.kz = hit.dz * a.launch;
    target.launched = true; target.wallPower = a.wallPower; target.launchedBy = hit.by;
    target.act = null; target.buffer = null; target.vx = target.vz = 0;
  } else if (!target.launched) {
    target.kx = hit.dx * a.knock; target.kz = hit.dz * a.knock;
  }
  target.freeze = Math.max(target.freeze, a.freeze);
  if (attacker && !hit.ranged) attacker.freeze = Math.max(attacker.freeze, a.freeze * 0.8);
  gainEnergy(attacker, a.energy);
  emit(w, "hit", { id: target.id, by: hit.by, move: a.name, kind: a.kind, damage: a.damage, energy: a.energy, launch: a.launch ?? 0, x: target.x, z: target.z, dx: hit.dx, dz: hit.dz });
  hurt(w, target, a.damage, a.name, hit.by);
  return "hit";
}

/**
 * Our attack touched someone whose own computer decides. Show the contact now, and hold them still for a
 * moment on heavy hits, so the wait for their answer reads as impact.
 */
function foresee(w, target, attacker, hit) {
  const a = hit.ability;
  if (attacker?.remote || (bracing(target) && !hit.unblockable)) return "hit"; // two other computers will settle it
  target.freeze = Math.max(target.freeze, a.freeze);
  if (a.launch) target.hold = 0.24;
  if (attacker && !hit.ranged) attacker.freeze = Math.max(attacker.freeze, a.freeze * 0.8);
  emit(w, "contact", { id: target.id, by: hit.by, move: a.name, launch: a.launch ?? 0, x: target.x, z: target.z, dx: hit.dx, dz: hit.dz });
  if (attacker?.act && !hit.ranged && !hit.unblockable) emit(w, "claim", { id: hit.by, target: target.id, ability: attacker.act.id, x: attacker.x, z: attacker.z, dx: hit.dx, dz: hit.dz });
  return "hit";
}

/** A braced hit costs nothing and throws the attacker back. */
function counter(w, f, attacker, hit) {
  const a = abilityOf(f);
  f.act = { ...f.act, phase: "recover", t: 0 };
  f.shield = 0.3;
  f.freeze = Math.max(f.freeze, a.freeze);
  gainEnergy(f, a.energy);
  const dx = attacker ? attacker.x - f.x : 0, dz = attacker ? attacker.z - f.z : 0, d = Math.hypot(dx, dz) || 1;
  const reaches = attacker && !hit.ranged && d <= a.radius;
  emit(w, "counter", { id: f.id, x: f.x, z: f.z, ranged: !!hit.ranged, ...(reaches ? { target: attacker.id, dx: dx / d, dz: dz / d } : {}) });
  if (reaches) strikeBack(w, f, attacker, dx / d, dz / d);
}

export function strikeBack(w, f, attacker, dx, dz) {
  strike(w, attacker, { by: f.id, ability: { ...braceOf(f), energy: 0 }, dx, dz, unblockable: true });
}

export function damageWall(w, wall, power, x, z) {
  if (wall.hp <= 0) return false;
  wall.hp = Math.max(0, wall.hp - power);
  const broke = wall.hp === 0;
  emit(w, "wall", { wall: wall.id, broke, power, x, z });
  return broke;
}

/** A launched fighter meets a wall. Returns true if they went through it. */
export function slam(w, f, wall, speed, x, z) {
  const damage = Math.round(RULES.slamDamage + speed * RULES.slamPerSpeed);
  const broke = damageWall(w, wall, f.wallPower, x, z);
  f.freeze = Math.max(f.freeze, broke ? 0.05 : 0.1);
  if (!broke) f.stun = RULES.slamStun;
  gainEnergy(byId(w, f.launchedBy), RULES.slamEnergy);
  emit(w, "slam", { id: f.id, by: f.launchedBy, wall: wall.id, broke, damage, speed, x, z, kx: f.kx, kz: f.kz });
  hurt(w, f, damage, broke ? "Through the wall" : "Slammed", f.launchedBy);
  return broke;
}

/** Outside the closing line you burn, faster the longer the round drags on. */
export function burn(w, dt) {
  if (!w.zone) return;
  for (const f of w.fighters) {
    if (f.remote || f.dead || f.fall || inZone(w.zone, f.x, f.z)) continue;
    f.burnt = (f.burnt ?? 0) + w.zone.damage * dt;
    if (f.burnt < 2) continue;
    f.burnt -= 2;
    emit(w, "burn", { id: f.id, x: f.x, z: f.z, damage: 2 });
    hurt(w, f, 2, "The closing yard", null);
  }
}
export const inZone = (zone, x, z) => ((x - zone.x) / zone.rx) ** 2 + ((z - zone.z) / zone.rz) ** 2 <= 1;

export function pitDamage(w, f) {
  hurt(w, f, RULES.pitDamage, "The drop", f.launchedBy);
}
