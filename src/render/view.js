// Turns the simulation's state and events into pictures. Reads the world, never changes it.
import * as THREE from "three";
import { Stage } from "./stage.js";
import { YardView } from "./yard-view.js";
import { KnellRig, DummyRig, bellGeometry, SWING_LEAD } from "./rig.js";
import { WickRig, emberMesh, hookMesh } from "./wick-rig.js";
import { SnipRig } from "./snip-rig.js";
import { MortarRig, stoneMesh, waveMesh, laidWall } from "./mortar-rig.js";
import { MatchView } from "./match-view.js";
import { Effects, Trail, Warning } from "./effects.js";
import { abilityOf, championOf } from "../sim/champions.js";
import { part, toon, COLORS, discard } from "./toon.js";

const RIGS = { knell: KnellRig, wick: WickRig, snip: SnipRig, mortar: MortarRig, dummy: DummyRig };
const SWUNG = ["arc", "charge", "leap", "flurry"]; // moves that leave a trail

export class View {
  constructor(canvas) {
    this.stage = new Stage(canvas);
    this.effects = new Effects(this.stage.scene);
    this.actors = new Map(); this.bricks = new Map(); this.drops = new Map();
    this.time = 0; this.watch = null; // id of the fighter the camera follows
    this.crown = null; // id of whoever wears the crown
    this.own = null;   // id of your fighter, which gets a ring underfoot
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.86, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: COLORS.chalk, transparent: true, opacity: 0.85, depthWrite: false }));
    this.stage.scene.add(this.ring);
    this.aside = 0; // shifts the picture left, to make room for a panel
  }

  /** remember: keep the cracks and rubble from the round before. */
  load(world, { remember = false } = {}) {
    const before = this.yard;
    this.yard = new YardView(this.stage.scene, world.yard, remember ? before : null);
    before?.dispose();
    this.match?.dispose(); this.match = world.yard.bell ? new MatchView(this.stage.scene, world.yard) : null;
    for (const a of this.actors.values()) this.#remove(a);
    this.actors.clear();
  }
  #remove(a) { discard(this.stage.scene, a.rig.root); a.trail?.dispose(); a.warning.dispose(); }

  /** Rebuild the fighters, after the team colours change. */
  repaint() { for (const a of this.actors.values()) this.#remove(a); this.actors.clear(); }

  /** Remember where everyone was, so frames between ticks can be blended. */
  beforeStep(world) {
    for (const f of world.fighters) { const a = this.#actor(f); a.was = { x: f.x, y: f.y, z: f.z, face: f.face }; }
  }

  #actor(f) {
    let a = this.actors.get(f.id);
    if (a && a.champion !== f.champion) { this.#remove(a); a = null; }
    if (!a) {
      const rig = new RIGS[f.champion](f.team); if (f.id === this.crown) rig.crown();
      a = { rig, champion: f.champion, warning: new Warning(this.stage.scene), trail: f.champion === "dummy" ? null : new Trail(this.stage.scene, 0xffe7a0), was: { x: f.x, y: f.y, z: f.z, face: f.face }, steps: 0 };
      this.stage.scene.add(rig.root); this.actors.set(f.id, a);
    }
    return a;
  }

  handle(world, events) {
    const fx = this.effects, st = this.stage;
    for (const e of events) {
      const mine = e.id === this.watch || e.by === this.watch, near = this.watch === null ? 0.5 : mine ? 1 : 0.4;
      const actor = this.actors.get(e.id);
      if (e.type === "contact") { // our hit on someone else's fighter, before their computer has confirmed it
        actor?.rig.hit(e.launch ? 0.9 : 0.6);
        fx.pow(e.x - e.dx * 0.3, 1.1, e.z - e.dz * 0.3, e.launch ? 1.7 : 1.05); fx.sparks(e.x, 1.1, e.z, e.launch ? 14 : 8, { dx: e.dx, dz: e.dz, speed: 11 });
        st.shake((e.launch ? 0.34 : 0.16) * near, e.dx, e.dz);
      } else if (e.type === "hit" && e.confirmed) {
        if (e.launch) { fx.dust(e.x, e.z, 9, { dx: e.dx * 0.5, dz: e.dz * 0.5, speed: 6 }); fx.ring(e.x, e.z, 2.6); st.zoom(0.8); }
      } else if (e.type === "hit") {
        const big = e.launch > 0;
        actor?.rig.hit(big ? 1 : 0.6);
        fx.pow(e.x - e.dx * 0.3, 1.1, e.z - e.dz * 0.3, big ? 1.9 : 1.15);
        fx.sparks(e.x, 1.1, e.z, big ? 18 : 9, { dx: e.dx, dz: e.dz, speed: big ? 15 : 10 });
        fx.dust(e.x, e.z, big ? 9 : 4, { dx: e.dx * 0.5, dz: e.dz * 0.5, speed: big ? 6 : 3 });
        if (big) fx.ring(e.x, e.z, 2.6);
        st.shake((big ? 0.42 : 0.2) * near, e.dx, e.dz); if (big && mine) st.zoom(0.8);
      } else if (e.type === "slam") {
        const v = Math.hypot(e.kx, e.kz) || 1, dx = e.kx / v, dz = e.kz / v;
        actor?.rig.hit(1.5);
        fx.pow(e.x, 1.1, e.z, 2.5); fx.shards(e.x, 1.5, e.z, e.broke ? 34 : 18, e.broke ? dx : -dx, e.broke ? dz : -dz);
        fx.dust(e.x, e.z, e.broke ? 20 : 11, { speed: 6, size: 0.45, color: 0xffd9b8, y: 0.5 });
        this.yard.scar(e.x - dx * 0.5, e.z - dz * 0.5, e.broke ? 2.3 : 1.5, -dx, -dz);
        st.shake((e.broke ? 0.75 : 0.55) * near, dx, dz); if (mine) st.zoom(e.broke ? 1.6 : 1.1);
      } else if (e.type === "wall") {
        const wall = this.yard.wall(e.wall); if (!wall) continue;
        const cx = (wall.ax + wall.bx) / 2, cz = (wall.az + wall.bz) / 2;
        let dx = -(wall.bz - wall.az), dz = wall.bx - wall.ax; const len = Math.hypot(dx, dz); dx /= len; dz /= len;
        if ((e.x - cx) * dx + (e.z - cz) * dz > 0) { dx = -dx; dz = -dz; } // blocks fly away from the hit
        this.yard.hitWall(e.wall, e.broke, dx, dz);
        if (e.broke) { fx.dust(cx, cz, 14, { speed: 5, size: 0.55, color: 0xffd9b8, y: 0.4 }); fx.shards(cx, 1.4, cz, 16, dx, dz); }
      } else if (e.type === "counter") {
        fx.pow(e.x, 1.2, e.z, 2.2, COLORS.bronze); fx.ring(e.x, e.z, 4.5, { color: COLORS.bronze, life: 0.45 }); fx.sparks(e.x, 1.2, e.z, 26, { speed: 14 });
        actor?.rig.hit(-0.8); st.shake(0.4 * near); if (mine) st.zoom(0.9);
      } else if (e.type === "land") {
        if (!e.radius) { fx.dust(e.x, e.z, 7, { speed: 4 }); continue; }
        fx.ring(e.x, e.z, e.radius + 0.6, { life: 0.3 }); fx.dust(e.x, e.z, 14, { speed: 6, size: 0.35 }); this.yard.scar(e.x, e.z, 0.8);
        actor?.rig.hit(0.7); st.shake(0.28 * near);
      } else if (e.type === "bellLands") {
        fx.pow(e.x, 0.8, e.z, 4.4); fx.ring(e.x, e.z, e.radius + 1.6, { life: 0.5 }); fx.ring(e.x, e.z, e.radius, { color: COLORS.bronze, life: 0.7 });
        fx.dust(e.x, e.z, 34, { speed: 11, size: 0.6, color: 0xffd9b8 }); fx.shards(e.x, 0.6, e.z, 30, 0, 0, 0x9c2f22); fx.sparks(e.x, 0.6, e.z, 24, { speed: 17 });
        this.yard.scar(e.x, e.z, e.radius * 0.95); st.shake(0.95); st.zoom(1.8);
      } else if (e.type === "fireBursts") {
        fx.pow(e.x, 0.9, e.z, 2.3, 0xff9a2e); fx.ring(e.x, e.z, e.radius + 0.4, { color: 0xffe03d, life: 0.3 });
        fx.sparks(e.x, 0.5, e.z, 16, { speed: 13, color: 0xffe03d }); fx.dust(e.x, e.z, 12, { speed: 5, size: 0.5, color: 0xff7a2e, y: 0.6 });
        this.yard.scar(e.x, e.z, 0.7); st.shake(0.26);
      } else if (e.type === "slash") {
        fx.ring(e.x, e.z, e.last ? 3.3 : 2.7, { color: e.last ? 0xffe03d : COLORS.chalk, life: 0.22 }); fx.sparks(e.x, 1.1, e.z, e.last ? 20 : 7, { speed: 12 }); if (e.last) st.shake(0.3 * near);
      } else if (e.type === "raised") {
        fx.dust(e.x, e.z, 14, { speed: 4, size: 0.42, color: 0xffb08a }); fx.shards(e.x, 0.4, e.z, 10, 0, 0, 0xd9603f); st.shake(0.22 * near);
      } else if (e.type === "crumbles") {
        fx.dust(e.x, e.z, 12, { speed: 3, size: 0.45, color: 0xffb08a, y: 0.4 }); fx.shards(e.x, 0.9, e.z, 12, 0, 0, 0xd9603f);
      } else if (e.type === "boxLands") {
        fx.pow(e.x, 0.8, e.z, 3.4); fx.ring(e.x, e.z, e.radius + 1.4, { life: 0.4 }); fx.dust(e.x, e.z, 28, { speed: 9, size: 0.55, color: 0xffb08a }); fx.shards(e.x, 0.6, e.z, 24, 0, 0, 0xd9603f);
        this.yard.scar(e.x, e.z, e.radius * 0.7); st.shake(0.75); st.zoom(1.4);
      } else if (e.type === "bellRung") {
        fx.ring(e.x, e.z, 5.5, { color: COLORS.bronze, life: 0.6 }); fx.ring(e.x, e.z, 3, { life: 0.4 }); fx.sparks(e.x, 1.6, e.z, 22, { speed: 9 }); st.shake(0.25);
        actor?.rig.hit(-0.6);
      } else if (e.type === "burn") fx.sparks(e.x, 0.8, e.z, 4, { speed: 5, color: 0xff7a2e });
      else if (e.type === "ko") {
        actor?.rig.hit(1.6); fx.pow(e.x, 1.1, e.z, 3); st.shake(0.6 * near); if (mine) st.zoom(1.5);
      } else if (e.type === "brickBreaks") {
        if (e.look === "ember") { fx.sparks(e.x, 1.1, e.z, 8, { speed: 6 }); fx.dust(e.x, e.z, 2, { y: 0.9, color: 0xff9a2e, size: 0.2 }); }
        else if (e.look === "wave") { fx.shards(e.x, 0.5, e.z, 16, 0, 0, 0xc93b26); fx.dust(e.x, e.z, 9, { speed: 5, size: 0.4 }); }
        else if (e.look === "stone") { fx.shards(e.x, 1, e.z, 4, 0, 0); fx.dust(e.x, e.z, 1, { y: 0.9, size: 0.2 }); }
        else if (e.look === "hook") fx.sparks(e.x, 1.1, e.z, 7, { speed: 8, color: COLORS.chalk });
        else { fx.shards(e.x, 1.1, e.z, 10, 0, 0); fx.dust(e.x, e.z, 3, { y: 0.9 }); }
      } else if (e.type === "fall") fx.dust(e.x, e.z, 8, { speed: 4 });
      else if (e.type === "climb" || e.type === "spawn") {
        const a = this.actors.get(e.id); if (a) { a.rig.drop = 6; a.landing = true; const f = world.fighters.find((o) => o.id === e.id); a.was = { x: f.x, y: f.y, z: f.z, face: f.face }; }
      } else if (e.type === "release") {
        const f = world.fighters.find((o) => o.id === e.id), kind = championOf(f).abilities[e.ability].kind;
        if (kind === "flare") { fx.pow(f.x, 1.2, f.z, 2.4, 0xffe03d); fx.ring(f.x, f.z, 2.9, { color: 0xffe03d, life: 0.3 }); fx.sparks(f.x, 1.2, f.z, 24, { speed: 13 }); }
        if (kind === "charge" || kind === "leap") fx.dust(f.x, f.z, 9, { speed: 5, dx: -e.dx * 0.6, dz: -e.dz * 0.6, size: 0.35 });
      }
    }
  }

  draw(world, alpha, dt) {
    this.time += dt;
    let sx = 0, sz = 0;
    for (const f of world.fighters) {
      const a = this.#actor(f), was = a.was, ability = abilityOf(f);
      const turn = Math.atan2(Math.sin(f.face - was.face), Math.cos(f.face - was.face));
      const at = { x: was.x + (f.x - was.x) * alpha, y: was.y + (f.y - was.y) * alpha, z: was.z + (f.z - was.z) * alpha, face: was.face + turn * alpha };
      a.at = at;
      a.rig.update(f, at, ability, dt, this.time);
      if (a.landing && a.rig.drop <= 0) { a.landing = false; a.rig.hit(0.9); this.effects.dust(f.x, f.z, 8, { speed: 4 }); }
      const early = ability?.kind === "arc" && f.act.phase === "windup" && f.act.t > ability.windup - SWING_LEAD;
      const swinging = ability && (f.act.phase !== "windup" || early) && SWUNG.includes(ability.kind) && !(f.act.phase === "recover" && f.act.t > 0.09);
      a.trail?.update(a.rig.neck, a.rig.tip, swinging, dt);
      this.#warn(f, a, at, ability);
      if (f.launched && !f.freeze && Math.random() < dt * 60) this.effects.dust(f.x, f.z, 1, { speed: 1.2, size: 0.42, y: 0.5 });
      const pace = Math.hypot(f.vx, f.vz);
      a.steps += pace * dt; if (a.steps > 1.5 && !f.air) { a.steps = 0; this.effects.dust(f.x, f.z, 1, { speed: 0.8, size: 0.17 }); this.onStep?.(f.id); }
      if (f.id === this.watch) { sx = at.x; sz = at.z; }
    }
    for (const [id, a] of this.actors) if (!world.fighters.some((f) => f.id === id)) { this.#remove(a); this.actors.delete(id); }
    if (this.watch === null) { const n = world.fighters.length || 1; for (const a of this.actors.values()) { sx += a.at.x / n; sz += a.at.z / n; } }
    const own = world.fighters.find((f) => f.id === this.own), under = own && this.actors.get(own.id).at;
    this.ring.visible = !!own && !own.dead && !own.fall && under.y < 0.5; if (under) this.ring.position.set(under.x, 0.055, under.z);
    this.#thrown(world); this.#falling(world);
    this.yard.update(dt);
    // Keep the nearest opponent in frame, so you always see where your launch ends up.
    const watched = world.fighters.find((f) => f.id === this.watch), foe = watched && world.fighters.filter((f) => f.team !== watched.team && !f.dead).map((f) => this.actors.get(f.id).at).sort((a, b) => Math.hypot(a.x - sx, a.z - sz) - Math.hypot(b.x - sx, b.z - sz))[0];
    if (foe) { sx = sx * 0.62 + foe.x * 0.38; sz = sz * 0.68 + foe.z * 0.32; }
    // Lead slightly towards the middle, so the yard stays framed near its edges.
    this.stage.follow(Math.max(-5.5, Math.min(5.5, sx * 0.7)) + this.aside, Math.max(-2.8, Math.min(3.2, sz * 0.6)) + (this.watch === null ? 4.2 : 1.2), dt);
    this.effects.update(dt, this.stage.camera);
    this.stage.render();
  }

  #warn(f, a, at, ability) {
    const w = a.warning, up = f.act?.phase === "windup", mine = f.team === 0;
    if (!ability || !up || ["bellDrop", "box", "raise"].includes(ability.kind)) { if (!(ability?.kind === "leap" && f.act.phase === "active")) return w.hide(); }
    const progress = f.act.t / ability.windup;
    if (ability.kind === "arc") w.show("arc", [ability.range + 0.3, ability.arc], at.x, at.z, at.face, progress, mine);
    else if (ability.kind === "charge") w.show("lane", [ability.speed * ability.active + ability.reach, 1.7], at.x, at.z, at.face, progress, mine);
    else if (ability.kind === "throw") w.show("lane", [Math.min(ability.range, 14) , ability.size * 2], at.x, at.z, at.face, progress, mine);
    else if (ability.kind === "scatter") w.show("arc", [ability.range + 0.6, ability.count * ability.spread + 0.1], at.x, at.z, at.face, progress, mine);
    else if (ability.kind === "flare" || ability.kind === "flurry") w.show("circle", [ability.radius + 0.4], at.x, at.z, 0, progress, mine);
    else if (ability.kind === "fireLine") w.show("lane", [ability.gap * ability.steps + 1, ability.radius * 2], at.x, at.z, at.face, progress, mine);
    else if (ability.kind === "leap" && ability.radius && f.act.lx !== undefined) w.show("circle", [ability.radius], f.act.lx, f.act.lz, 0, f.act.t / ability.active, mine);
    else w.hide();
  }

  #thrown(world) {
    const seen = new Set();
    for (const b of world.bricks) {
      seen.add(b.id);
      let m = this.bricks.get(b.id);
      const look = b.ability.look;
      if (!m) { m = look === "ember" ? emberMesh() : look === "hook" ? hookMesh() : look === "stone" ? stoneMesh() : look === "wave" ? waveMesh(b.ability.size) : part(new THREE.BoxGeometry(0.62, 0.32, 0.36), toon(COLORS.stone)); this.stage.scene.add(m); this.bricks.set(b.id, m); }
      m.position.set(b.x, 1.05, b.z);
      if (look === "hook") {
        m.rotation.set(0, Math.atan2(b.dx, b.dz), 0);
        const from = this.actors.get(b.by)?.rig.tip, chain = m.userData.chain; // the chain runs back to the hand that threw it
        if (from) { const end = m.worldToLocal(from.clone()); chain.position.copy(end).multiplyScalar(0.5); chain.scale.set(1, 1, end.length()); chain.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), end.normalize()); }
      } else if (look === "wave") {
        m.position.y = Math.sin(this.time * 30) * 0.06; m.rotation.set(0, Math.atan2(b.dx, b.dz), 0);
        this.effects.dust(b.x, b.z, 1, { speed: 2.5, size: 0.4 }); if (Math.random() < 0.35) this.effects.shards(b.x, 0.5, b.z, 1, 0, 0, 0xc93b26);
      } else if (look === "ember") { m.rotation.set(0, Math.atan2(b.dx, b.dz), 0); m.scale.setScalar(1 + Math.sin(this.time * 40) * 0.08); this.effects.sparks(b.x, 1.05, b.z, 1, { speed: 1.5, color: 0xff9a2e }); }
      else m.rotation.set(this.time * 13, Math.atan2(b.dx, b.dz), this.time * 6);
      if (!look && b.speed > 15) this.effects.sparks(b.x, 1.05, b.z, 1, { speed: 2 });
    }
    for (const [id, m] of this.bricks) if (!seen.has(id)) { discard(this.stage.scene, m); this.bricks.delete(id); }
  }

  #falling(world) {
    const seen = new Set();
    for (const d of world.drops) {
      seen.add(d.id);
      let o = this.drops.get(d.id);
      if (d.ability.look === "fire") {
        if (!o) { o = { fire: true, warning: new Warning(this.stage.scene) }; this.drops.set(d.id, o); }
        o.warning.show("circle", [d.ability.radius], d.x, d.z, 0, d.t / d.ability.fuse, d.team === 0);
        if (Math.random() < 0.3) this.effects.sparks(d.x, 0.2, d.z, 1, { speed: 3, color: 0xff9a2e });
        continue;
      }
      if (d.walls) {
        if (!o) {
          o = { box: new THREE.Group(), warning: new Warning(this.stage.scene) }; const r = d.ability.radius;
          for (let i = 0; i < 4; i++) { const side = laidWall(r * 2), a = i * Math.PI / 2; side.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); side.rotation.y = a; o.box.add(side); }
          this.stage.scene.add(o.box); this.drops.set(d.id, o);
        }
        const k = d.t / d.ability.fuse;
        o.warning.show("circle", [d.ability.radius * 1.15], d.x, d.z, 0, k, d.team === 0);
        o.box.position.set(d.x, (1 - k * k) * 20, d.z);
        continue;
      }
      if (!o) {
        const band = (r, y, thick) => part(new THREE.TorusGeometry(r, thick, 8, 36), toon(COLORS.bronzeDark), { at: [0, y, 0], turn: [Math.PI / 2, 0, 0] });
        o = { bell: part(bellGeometry(), toon(0xf09a1c)), warning: new Warning(this.stage.scene) };
        o.bell.add(band(0.53, -0.29, 0.028), band(0.345, 0.1, 0.022), band(0.325, 0.2, 0.014), band(0.13, 0.66, 0.035));
        this.stage.scene.add(o.bell); this.drops.set(d.id, o);
      }
      const k = d.t / d.ability.fuse;
      o.warning.show("circle", [d.ability.radius], d.x, d.z, 0, k, d.team === 0);
      o.bell.scale.setScalar(4.1); o.bell.position.set(d.x, 1.6 + (1 - k * k) * 24, d.z); o.bell.rotation.set(Math.sin(this.time * 14) * 0.07, this.time * 2, 0);
    }
    for (const [id, o] of this.drops) if (!seen.has(id)) {
      if (o.fire || o.box) { o.warning.dispose(); if (o.box) discard(this.stage.scene, o.box); this.drops.delete(id); continue; }
      // The bell stands where it fell for a moment, then sinks into the clay.
      if (!o.landed) { o.landed = this.time; o.warning.dispose(); }
      const t = this.time - o.landed, ring = Math.exp(-t * 7) * Math.sin(t * 38);
      o.bell.position.y = 1.55 - Math.max(0, t - 0.22) ** 2 * 45; o.bell.rotation.x = ring * 0.12; o.bell.scale.set(4.1 + ring * 0.6, 4.1 - ring * 0.9, 4.1 + ring * 0.6);
      if (t > 0.6) { discard(this.stage.scene, o.bell); this.drops.delete(id); }
    }
  }

  /** Screen position above a fighter's head. */
  above(id) { const a = this.actors.get(id); return a?.at && a.rig.root.visible ? this.stage.toScreen(a.at.x, (a.rig.tall ?? 2.75) + Math.max(-3, a.rig.root.position.y), a.at.z) : null; }
}
