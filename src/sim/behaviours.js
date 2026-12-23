// What each kind of ability does. Hooks: release (wind-up ends), during (each active tick), finish (active ends).
import { strike, enemies, byId, damageWall, emit } from "./combat.js";
import { toGround, wallContact, buildWall } from "./yard.js";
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
    if (to.d <= ability.radius + championOf(o).radius) strike(w, o, { by, ability, dx: to.dx, dz: to.dz, ranged: !!ability.group, unblockable: !!ability.group });
  }
}

export const leapHeight = (a, t) => 4 * (a.height ?? 2.4) * t * (1 - t);

/** A braced throw goes straight back where it came from, harder. `by` is whoever braced. */
export function sentBack(b, by) {
  return { dx: -b.dx, dz: -b.dz, speed: Math.min(30, b.speed * 1.5), left: b.ability.range + 4, by: by.id, team: by.team, ability: { ...b.ability, pull: false, damage: 12, launch: 19, wallPower: 1, energy: 0, freeze: 0.1 } };
}

/** Leaps can cross walls, but never end inside one. */
function clearOfWalls(yard, p, radius) {
  for (let pass = 0; pass < 3; pass++) for (const wall of yard.walls) {
    const c = wall.hp > 0 && wallContact(wall, p.x, p.z, radius);
    if (c) p = toGround(yard, p.x + c.nx * c.depth, p.z + c.nz * c.depth, 0.1);
  }
  return p;
}

export const BEHAVIOURS = {
  arc: {
    release(w, f, a) {
      const { act } = f;
      for (const o of enemies(w, f)) {
        if (f.act !== act) return; // someone blocked it and threw them back
        const to = towards(f, o, act);
        const facing = to.dx * act.dx + to.dz * act.dz;
        const near = to.d < 1.3; // point blank always counts as in front unless they're right behind you
        if (to.d <= a.range + championOf(o).radius && facing >= (near ? -0.2 : Math.cos(a.arc / 2))) {
          strike(w, o, { by: f.id, ability: a, dx: act.dx, dz: act.dz });
        }
      }
    },
  },
  charge: {
    during(w, f, a) {
      f.vx = f.act.dx * a.speed; f.vz = f.act.dz * a.speed;
      if (f.act.landed && !a.through) return;
      for (const o of enemies(w, f)) {
        if (f.act.struck?.includes(o.id)) continue;
        const to = towards(f, o, f.act);
        if (to.d <= a.reach && to.dx * f.act.dx + to.dz * f.act.dz > 0.3) {
          if (strike(w, o, { by: f.id, ability: a, dx: f.act.dx, dz: f.act.dz }) === "miss") continue;
          if (a.through && f.act?.phase === "active") { f.act.landed = true; continue; } // straight on past them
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
      const to = clearOfWalls(w.yard, toGround(w.yard, f.x + f.act.dx * d, f.z + f.act.dz * d, 1), championOf(f).radius);
      Object.assign(f.act, { fx: f.x, fz: f.z, lx: to.x, lz: to.z });
      f.air = true; f.vx = f.vz = 0;
    },
    during(w, f, a) {
      const t = Math.min(1, f.act.t / a.active);
      f.x = f.act.fx + (f.act.lx - f.act.fx) * t;
      f.z = f.act.fz + (f.act.lz - f.act.fz) * t;
      f.y = leapHeight(a, t);
    },
    finish(w, f, a) {
      f.air = false; f.y = 0;
      emit(w, "land", { id: f.id, ability: f.act.id, x: f.x, z: f.z, radius: a.radius });
      if (a.radius) burst(w, f.id, f.team, f.x, f.z, a);
    },
  },
  /** Several quick hits around you while you keep moving. The last one launches. */
  flurry: {
    during(w, f, a) {
      const beat = Math.min(a.hits, Math.floor(f.act.t / a.active * a.hits) + 1);
      if (beat <= (f.act.beat ?? 0)) return;
      f.act.beat = beat;
      const last = beat === a.hits, { act } = f;
      emit(w, "slash", { id: f.id, x: f.x, z: f.z, beat, last });
      burst(w, f.id, f.team, f.x, f.z, last ? { ...a, ...a.last } : a);
      if (last && f.act === act) act.landed = true;
    },
  },
  raise: {
    release(w, f, a) {
      const { dx, dz } = f.act, x = f.x + dx * a.distance, z = f.z + dz * a.distance, h = a.width / 2, n = f.built = (f.built ?? 0) + 1;
      buildWall(w.yard, `${f.id}-${n}`, x - dz * h, z + dx * h, x + dz * h, z - dx * h, a.lasts);
      emit(w, "raised", { id: f.id, wall: `${f.id}-${n}`, x, z });
      // Anyone standing where it comes up goes flying, away from the builder.
      for (const o of enemies(w, f)) {
        const along = (o.x - x) * dz - (o.z - z) * dx, off = (o.x - x) * dx + (o.z - z) * dz;
        if (Math.abs(along) < h + 0.3 && Math.abs(off) < a.radius) strike(w, o, { by: f.id, ability: a, dx, dz, ranged: true });
      }
    },
  },
  /** Four walls come down around a spot, then everything inside is thrown at them. */
  box: {
    release(w, f, a) {
      const d = Math.min(a.range, Math.hypot(f.act.tx - f.x, f.act.tz - f.z)), to = toGround(w.yard, f.x + f.act.dx * d, f.z + f.act.dz * d, 0.2);
      const n = f.built = (f.built ?? 0) + 4;
      w.drops.push({ id: w.nextId++, by: f.id, team: f.team, x: to.x, z: to.z, t: 0, walls: [0, 1, 2, 3].map((i) => `${f.id}-${n - i}`), ability: { ...a, group: `${f.id}:${w.time.toFixed(3)}` } });
      emit(w, "boxCalled", { id: f.id, x: to.x, z: to.z });
    },
  },
  flare: { release(w, f, a) { burst(w, f.id, f.team, f.x, f.z, a); } },
  brace: {}, // handled in combat.js, because it reacts to being hit
  bellDrop: {
    release(w, f, a) {
      const d = Math.min(a.range, Math.hypot(f.act.tx - f.x, f.act.tz - f.z));
      const to = toGround(w.yard, f.x + f.act.dx * d, f.z + f.act.dz * d, 0.2);
      w.drops.push({ id: w.nextId++, by: f.id, team: f.team, x: to.x, z: to.z, t: 0, ability: { ...a, group: `${f.id}:${w.time.toFixed(3)}` } });
      emit(w, "bellCalled", { id: f.id, x: to.x, z: to.z });
    },
  },
  fireLine: {
    release(w, f, a) {
      const group = `${f.id}:${w.time.toFixed(3)}`;
      for (let i = 0; i < a.steps; i++) {
        const x = f.x + f.act.dx * a.gap * (i + 0.8), z = f.z + f.act.dz * a.gap * (i + 0.8);
        w.drops.push({ id: w.nextId++, by: f.id, team: f.team, x, z, t: 0, ability: { ...a, fuse: a.fuse + i * a.every, group } });
      }
      emit(w, "fireLit", { id: f.id, x: f.x, z: f.z });
    },
  },
  scatter: {
    release(w, f, a) {
      const face = Math.atan2(f.act.dx, f.act.dz);
      for (let i = 0; i < a.count; i++) {
        const angle = face + (i - (a.count - 1) / 2) * a.spread, dx = Math.sin(angle), dz = Math.cos(angle);
        w.bricks.push({ id: w.nextId++, from: f.act.id, by: f.id, team: f.team, x: f.x + dx * 0.8, z: f.z + dz * 0.8, dx, dz, speed: a.speed, left: a.range, ability: a });
      }
      emit(w, "thrown", { id: f.id, look: a.look, x: f.x, z: f.z });
    },
  },
  throw: {
    release(w, f, a) {
      w.bricks.push({ id: w.nextId++, from: f.act.id, by: f.id, team: f.team, x: f.x + f.act.dx * 0.8, z: f.z + f.act.dz * 0.8, dx: f.act.dx, dz: f.act.dz, speed: a.speed, left: a.range, ability: a });
      emit(w, "thrown", { id: f.id, look: a.look ?? "brick", x: f.x, z: f.z });
    },
  },
};

export function stepDrops(w, dt) {
  w.drops = w.drops.filter((d) => {
    d.t += dt;
    if (d.t < d.ability.fuse) return true;
    if (d.walls) {
      const r = d.ability.radius, corners = [[-r, -r], [r, -r], [r, r], [-r, r]];
      corners.forEach(([ax, az], i) => { const [bx, bz] = corners[(i + 1) % 4]; buildWall(w.yard, d.walls[i], d.x + ax, d.z + az, d.x + bx, d.z + bz, d.ability.lasts, 3); });
    }
    emit(w, { fire: "fireBursts", box: "boxLands" }[d.ability.look] ?? "bellLands", { x: d.x, z: d.z, radius: d.ability.radius });
    burst(w, d.by, d.team, d.x, d.z, d.ability);
    if (byId(w, d.by)?.remote) return false; // their computer reports the damage to walls
    if (!d.walls) for (const wall of w.yard.walls) if (wall.hp > 0 && wallContact(wall, d.x, d.z, d.ability.radius - 0.6)) damageWall(w, wall, d.ability.wallPower, d.x, d.z);
    return false;
  });
}

export function stepBricks(w, dt) {
  w.bricks = w.bricks.filter((b) => {
    const step = b.speed * dt;
    b.x += b.dx * step; b.z += b.dz * step; b.left -= step;
    if (b.left <= 0) return false;
    if (!b.ability.through) for (const wall of w.yard.walls) {
      if (wall.hp > 0 && wallContact(wall, b.x, b.z, Math.min(0.3, b.ability.size))) { emit(w, "brickBreaks", { look: b.ability.look, x: b.x, z: b.z }); return false; }
    }
    for (const o of w.fighters) {
      if (o.team === b.team || o.dead) continue;
      if (Math.hypot(o.x - b.x, o.z - b.z) > championOf(o).radius + b.ability.size) continue;
      const result = strike(w, o, { by: b.by, ability: b.ability, dx: b.dx, dz: b.dz, ranged: true });
      if (result === "miss") continue;
      if (result === "braced") {
        const thrower = byId(w, b.by)?.champion;
        Object.assign(b, sentBack(b, o));
        emit(w, "reflect", { id: o.id, thrower, ability: b.from, x: b.x, z: b.z, dx: b.dx, dz: b.dz });
        return true;
      }
      emit(w, "brickBreaks", { look: b.ability.look, x: b.x, z: b.z });
      return false;
    }
    return true;
  });
}
