// What each kind of ability does. Hooks: release (wind-up ends), during (each active tick), finish (active ends).
import { strike, enemies, damageWall, emit } from "./combat.js";
import { toGround, wallContact } from "./yard.js";
import { championOf } from "./champions.js";

const towards = (f, o, fallback) => {
  const dx = o.x - f.x, dz = o.z - f.z, d = Math.hypot(dx, dz);
  return d > 1e-3 ? { dx: dx / d, dz: dz / d, d } : { ...fallback, d: 0 };
};

/** Hit everyone around a point, pushing outwards. */
export function burst(w, by, team, x, z, ability) {
  for (const o of w.fighters) {
    if (o.team === team || o.dead) continue;
    const to = towards({ x, z }, o, { dx: 0, dz: 1 });
    if (to.d <= ability.radius + championOf(o).radius) strike(w, o, { by, ability, dx: to.dx, dz: to.dz, ranged: ability.kind === "bellDrop", unblockable: ability.kind === "bellDrop" });
  }
}

export const BEHAVIOURS = {
  arc: {
    release(w, f, a) {
      for (const o of enemies(w, f)) {
        const to = towards(f, o, f.act);
        const facing = to.dx * f.act.dx + to.dz * f.act.dz;
        const near = to.d < 1.3; // point blank always counts as in front unless they're right behind you
        if (to.d <= a.range + championOf(o).radius && facing >= (near ? -0.2 : Math.cos(a.arc / 2))) {
          strike(w, o, { by: f.id, ability: a, dx: f.act.dx, dz: f.act.dz });
        }
      }
    },
  },
  charge: {
    during(w, f, a) {
      f.vx = f.act.dx * a.speed; f.vz = f.act.dz * a.speed;
      if (f.act.landed) return;
      for (const o of enemies(w, f)) {
        const to = towards(f, o, f.act);
        if (to.d <= a.reach && to.dx * f.act.dx + to.dz * f.act.dz > 0.3) {
          if (strike(w, o, { by: f.id, ability: a, dx: f.act.dx, dz: f.act.dz }) === "miss") continue;
          if (f.act) { f.act.landed = true; f.act.phase = "recover"; f.act.t = 0; }
          f.vx = f.vz = 0;
          return;
        }
      }
    },
    finish(w, f) { f.vx *= 0.2; f.vz *= 0.2; },
  },
  leap: {
    release(w, f, a) {
      const d = Math.min(a.range, Math.hypot(f.act.tx - f.x, f.act.tz - f.z));
      const to = toGround(w.yard, f.x + f.act.dx * d, f.z + f.act.dz * d, 1);
      Object.assign(f.act, { fx: f.x, fz: f.z, lx: to.x, lz: to.z });
      f.air = true; f.vx = f.vz = 0;
    },
    during(w, f, a) {
      const t = Math.min(1, f.act.t / a.active);
      f.x = f.act.fx + (f.act.lx - f.act.fx) * t;
      f.z = f.act.fz + (f.act.lz - f.act.fz) * t;
      f.y = 4 * 2.4 * t * (1 - t);
    },
    finish(w, f, a) {
      f.air = false; f.y = 0;
      emit(w, "land", { id: f.id, x: f.x, z: f.z, radius: a.radius });
      burst(w, f.id, f.team, f.x, f.z, a);
    },
  },
  brace: {}, // handled in combat.js, because it reacts to being hit
  bellDrop: {
    release(w, f, a) {
      const d = Math.min(a.range, Math.hypot(f.act.tx - f.x, f.act.tz - f.z));
      const to = toGround(w.yard, f.x + f.act.dx * d, f.z + f.act.dz * d, 0.2);
      w.drops.push({ id: w.nextId++, by: f.id, team: f.team, x: to.x, z: to.z, t: 0, ability: a });
      emit(w, "bellCalled", { id: f.id, x: to.x, z: to.z });
    },
  },
  throw: {
    release(w, f, a) {
      w.bricks.push({ id: w.nextId++, by: f.id, team: f.team, x: f.x + f.act.dx * 0.8, z: f.z + f.act.dz * 0.8, dx: f.act.dx, dz: f.act.dz, speed: a.speed, left: a.range, ability: a });
      emit(w, "thrown", { id: f.id, x: f.x, z: f.z });
    },
  },
};

export function stepDrops(w, dt) {
  w.drops = w.drops.filter((d) => {
    d.t += dt;
    if (d.t < d.ability.fuse) return true;
    emit(w, "bellLands", { x: d.x, z: d.z, radius: d.ability.radius });
    burst(w, d.by, d.team, d.x, d.z, d.ability);
    for (const wall of w.yard.walls) if (wall.hp > 0 && wallContact(wall, d.x, d.z, d.ability.radius - 0.6)) damageWall(w, wall, d.ability.wallPower, d.x, d.z);
    return false;
  });
}

export function stepBricks(w, dt) {
  w.bricks = w.bricks.filter((b) => {
    const step = b.speed * dt;
    b.x += b.dx * step; b.z += b.dz * step; b.left -= step;
    if (b.left <= 0) return false;
    for (const wall of w.yard.walls) {
      if (wall.hp > 0 && wallContact(wall, b.x, b.z, b.ability.size)) { emit(w, "brickBreaks", { x: b.x, z: b.z }); return false; }
    }
    for (const o of w.fighters) {
      if (o.team === b.team || o.dead) continue;
      if (Math.hypot(o.x - b.x, o.z - b.z) > championOf(o).radius + b.ability.size) continue;
      const result = strike(w, o, { by: b.by, ability: b.ability, dx: b.dx, dz: b.dz, ranged: true });
      if (result === "miss") continue;
      if (result === "braced") {
        // Straight back where it came from, harder.
        b.dx = -b.dx; b.dz = -b.dz; b.speed *= 1.8; b.left = b.ability.range; b.by = o.id; b.team = o.team;
        b.ability = { ...b.ability, damage: 12, launch: 19, wallPower: 1, freeze: 0.1 };
        return true;
      }
      emit(w, "brickBreaks", { x: b.x, z: b.z });
      return false;
    }
    return true;
  });
}
