// Animated characters, built and posed in code. Only the weapon and body are posed; arms follow with two-bone IK.
import * as THREE from "three";
import { toon, part, COLORS } from "./toon.js";

export const ball = new THREE.SphereGeometry(1, 20, 14);
const limb = new THREE.CapsuleGeometry(1, 1, 4, 10).translate(0, 0, 0);
ball.userData.shared = limb.userData.shared = true;
export const SWING_LEAD = 0.08;
const UP = new THREE.Vector3(0, 1, 0);
export const ease = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
const mix = (a, b, t) => a + (b - a) * t;
const turnTo = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Shared body handling: squash, tumbling, flashing, falling. */
class Rig {
  constructor() {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.materials = [];
    this.flash = 0; this.squash = 0; this.squashSpeed = 0; this.walk = 0; this.tumble = 0; this.drop = 0;
  }
  paint(color) { const m = toon(color); this.materials.push(m); return m; }
  /** For whoever did best in the last match. */
  crown() {
    const gold = toon(0xffd23b), g = new THREE.Group(); g.position.set(0, this.crownY + 0.14, -0.02); g.rotation.z = -0.1; g.scale.setScalar(1.7);
    this.tall = (this.tall ?? 2.75) + 0.55; // keep the name and health clear of it
    g.add(part(new THREE.CylinderGeometry(0.25, 0.22, 0.14, 14, 1, true), toon(0xffd23b, { side: THREE.DoubleSide })), part(new THREE.TorusGeometry(0.225, 0.035, 6, 18), gold, { at: [0, -0.07, 0], turn: [Math.PI / 2, 0, 0] }));
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.add(part(new THREE.ConeGeometry(0.07, 0.2, 5), gold, { at: [Math.sin(a) * 0.24, 0.14, Math.cos(a) * 0.24] })); }
    this.head.add(g);
  }
  crownY = 0.52;
  hit(strength) { this.flash = 1; this.squashSpeed -= strength * 9; }

  base(f, at, dt, time) {
    this.root.visible = !(f.dead && f.respawn < 1.05);
    this.flash = Math.max(0, this.flash - dt * 9);
    const blink = f.shield > 0.02 && !f.dead ? (Math.sin(time * 30) > 0 ? 0.35 : 0) : 0;
    for (const m of this.materials) m.emissive.setRGB(1, 0.95, 0.85).multiplyScalar(Math.max(this.flash * 0.9, blink));
    // A spring gives squash and stretch that settles by itself.
    this.squashSpeed += (-this.squash * 260 - this.squashSpeed * 15) * dt;
    this.squash += this.squashSpeed * dt;
    const s = Math.max(-0.45, Math.min(0.45, this.squash));
    this.body.scale.set(1 - s * 0.5, 1 + s, 1 - s * 0.5);

    this.root.position.set(at.x, at.y, at.z);
    this.root.rotation.set(0, at.face, 0);
    this.root.scale.setScalar(1);
    this.drop = Math.max(0, this.drop - dt * 14);
    this.root.position.y += this.drop;
    if (f.fall) {
      const t = f.fall.t;
      this.root.position.y = -0.5 * 26 * t * t + 1.4 * t;
      this.root.scale.setScalar(Math.max(0.2, 1 - t * 0.6));
    }
    const flying = (f.launched || f.dead) && !f.freeze;
    if (f.launched || f.dead || f.fall) {
      if (flying || f.fall) this.tumble += dt * 15;
      const away = Math.atan2(f.kx, f.kz);
      if (Math.hypot(f.kx, f.kz) > 1) this.root.rotation.y = away + Math.PI; // thrown backwards, still facing the hit
      this.body.rotation.x = -Math.min(1.25, this.tumble * 0.35) + Math.sin(this.tumble) * 0.18;
      this.body.position.y = Math.min(0.55, this.tumble * 0.3);
    } else {
      this.tumble = 0;
      const dizzy = f.stun > 0 ? 1 : 0;
      this.body.rotation.x += ((dizzy ? -0.18 : 0) - this.body.rotation.x) * Math.min(1, dt * 14);
      this.body.rotation.z = dizzy * Math.sin(time * 11) * 0.16;
      this.body.position.y += (0 - this.body.position.y) * Math.min(1, dt * 16);
    }
  }
}

export function arm(rig, material, thickness) {
  const bones = [0, 1].map(() => { const m = part(limb, material, { scale: [thickness, 0.3, thickness] }); rig.body.add(m); return m; });
  const elbow = new THREE.Vector3(), dir = new THREE.Vector3(), mid = new THREE.Vector3(), bend = new THREE.Vector3();
  const lay = (mesh, a, b) => {
    dir.subVectors(b, a); const len = dir.length() || 1e-3;
    mesh.position.addVectors(a, b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(UP, dir.divideScalar(len));
    mesh.scale.set(thickness, len / 2.2, thickness);
  };
  return (shoulder, hand, hint, length = 0.52) => {
    mid.addVectors(shoulder, hand).multiplyScalar(0.5);
    dir.subVectors(hand, shoulder); const half = dir.length() / 2; dir.normalize();
    bend.copy(hint).addScaledVector(dir, -hint.dot(dir)).normalize();
    elbow.copy(mid).addScaledVector(bend, Math.sqrt(Math.max(0, length * length - half * half)));
    lay(bones[0], shoulder, elbow); lay(bones[1], elbow, hand);
  };
}

export function bellGeometry() {
  const p = [[0.001, 0.62], [0.12, 0.62], [0.24, 0.55], [0.3, 0.4], [0.33, 0.15], [0.4, -0.08], [0.54, -0.3], [0.56, -0.38], [0.46, -0.38], [0.3, -0.1], [0.001, 0.1]];
  return new THREE.LatheGeometry(p.reverse().map(([x, y]) => new THREE.Vector2(x, y)), 22); // bottom to top, so it faces outwards
}

/** Two feet, two hands and something to hold. Subclasses build the body and choose the poses. */
export class PersonRig extends Rig {
  build = { foot: 0.3, head: 1.78, shoulder: 0.6, shoulderY: 1.3, hands: 0.42, neck: 0.7, tip: 1.85 };
  update(f, at, ability, dt, time) {
    const b = this.build;
    this.base(f, at, dt, time);
    if (f.freeze > 0 && !f.dead) dt = 0; // hit-stop: hold the pose
    const want = this.target(f, ability, time), p = this.pose, k = 1 - Math.exp(-want.rate * dt);
    if (want.snap) { if (dt) { p.yaw = mix(want.from.yaw, want.yaw, want.k); p.twist = mix(want.from.twist, want.twist, want.k); } }
    else { p.yaw = mix(p.yaw, turnTo(p.yaw, want.yaw), k); p.twist = mix(p.twist, want.twist, k); }
    for (const key of ["pitch", "x", "y", "z", "lean", "crouch", "bell"]) p[key] = mix(p[key], want[key], k);
    if (f.launched || f.fall || f.stun > 0 || f.dead) { p.pitch = mix(p.pitch, -0.2, 1 - Math.exp(-10 * dt)); p.y = mix(p.y, 0.7, 1 - Math.exp(-10 * dt)); }

    // Feet: a walk cycle driven by distance, so they never slide.
    const speed = Math.hypot(f.vx, f.vz), moving = Math.min(1, speed / 3), grounded = !f.launched && !f.fall && !f.dead;
    this.walk += speed * dt * 2.1;
    const c = Math.cos(at.face), s = Math.sin(at.face), ahead = speed > 0.1 ? (f.vx * s + f.vz * c) / speed : 0, aside = speed > 0.1 ? (f.vx * c - f.vz * s) / speed : 0;
    this.feet.forEach((foot, i) => {
      const phase = this.walk + i * Math.PI, swing = Math.sin(phase) * 0.36 * moving;
      foot.position.set((i ? b.foot : -b.foot) + aside * swing, 0.17 + Math.max(0, Math.cos(phase)) * 0.24 * moving, 0.05 + ahead * swing);
      if (!grounded) foot.position.set(i ? 0.34 : -0.34, 0.75 + (i ? 0.12 : 0), 0.62);
      if (f.air) foot.position.set(i ? 0.28 : -0.28, 0.4, -0.1);
    });
    const bob = Math.abs(Math.sin(this.walk)) * 0.09 * moving - Math.max(0, p.crouch) * 0.6;
    this.torso.position.y = bob; this.head.position.y = b.head + bob * 1.15;
    this.torso.rotation.set(p.lean, p.twist, Math.sin(this.walk) * 0.06 * moving);
    this.head.rotation.set(-p.lean * 0.3 + (f.stun > 0 ? Math.sin(time * 9) * 0.3 : 0), p.twist * 0.25, 0);
    this.head.position.z = 0.12 + p.lean * 0.7;

    const dir = new THREE.Vector3(Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch));
    const grip = new THREE.Vector3(p.x, p.y + bob, p.z + p.lean * 0.3);
    this.weapon.position.copy(grip); this.weapon.quaternion.setFromUnitVectors(UP, dir);
    this.bell.scale.setScalar(p.bell);
    this.hands[1].position.copy(grip); this.hands[0].position.copy(grip).addScaledVector(dir, b.hands);
    const turn = (x) => new THREE.Vector3(x, b.shoulderY + bob, 0.02).applyAxisAngle(UP, p.twist).add(new THREE.Vector3(0, 0, p.lean * 0.5));
    this.arms[0](turn(-b.shoulder), this.hands[0].position, new THREE.Vector3(-1, -0.7, -0.4));
    this.arms[1](turn(b.shoulder), this.hands[1].position, new THREE.Vector3(1, -0.7, -0.4));
    this.root.updateMatrixWorld(true);
    this.neck.set(0, b.neck, 0).applyMatrix4(this.weapon.matrixWorld); this.tip.set(0, b.tip, 0).applyMatrix4(this.weapon.matrixWorld);
  }
}

export class KnellRig extends PersonRig {
  constructor(team) {
    super();
    const coat = this.paint(COLORS.teams[team]), dark = this.paint(COLORS.teamsDark[team]), skin = this.paint(COLORS.skin);
    const chalk = this.paint(COLORS.chalk), leather = this.paint(0x4a2420), bronze = this.paint(COLORS.bronze), wood = this.paint(COLORS.wood);
    const ink = toon(0x1d1113), b = this.body;

    this.feet = [-1, 1].map((s) => { const m = part(ball, leather, { at: [s * 0.3, 0.17, 0.05], scale: [0.21, 0.17, 0.31] }); this.root.add(m); return m; });
    this.torso = new THREE.Group(); b.add(this.torso);
    const skirt = new THREE.LatheGeometry([[0.001, 0.3], [0.68, 0.24], [0.74, 0.28], [0.6, 0.6], [0.5, 0.95], [0.001, 0.95]].map(([x, y]) => new THREE.Vector2(x, y)), 20);
    this.torso.add(
      part(skirt, dark), part(ball, coat, { at: [0, 1.12, 0], scale: [0.66, 0.6, 0.56] }),
      part(new THREE.TorusGeometry(0.6, 0.085, 8, 24), leather, { at: [0, 0.8, 0], turn: [Math.PI / 2, 0, 0] }),
      part(new RoundedPlate(), bronze, { at: [0, 0.8, 0.62] }),
      part(ball, chalk, { at: [0, 1.52, 0.02], scale: [0.45, 0.16, 0.42] }), // scarf
      part(ball, chalk, { at: [0.3, 1.36, -0.42], scale: [0.13, 0.32, 0.09], turn: [0.4, 0, 0.3] }),
    );
    // Shoulder pads read well from above and show which way he faces.
    this.torso.add(part(ball, chalk, { at: [-0.66, 1.34, 0], scale: [0.27, 0.23, 0.29] }), part(ball, chalk, { at: [0.66, 1.34, 0], scale: [0.27, 0.23, 0.29] }));

    this.head = new THREE.Group(); this.head.position.set(0, 1.78, 0.12); b.add(this.head);
    const cap = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
    this.head.add(
      part(ball, skin, { scale: [0.33, 0.33, 0.33] }), part(ball, skin, { at: [0, -0.02, 0.36], scale: [0.11, 0.1, 0.12] }),
      part(ball, chalk, { at: [-0.15, -0.13, 0.31], scale: [0.21, 0.1, 0.13], turn: [0, 0.4, 0.35] }),
      part(ball, chalk, { at: [0.15, -0.13, 0.31], scale: [0.21, 0.1, 0.13], turn: [0, -0.4, -0.35] }),
      part(ball, ink, { at: [-0.13, 0.05, 0.3], scale: [0.045, 0.065, 0.04], ink: false }), part(ball, ink, { at: [0.13, 0.05, 0.3], scale: [0.045, 0.065, 0.04], ink: false }),
      part(cap, coat, { at: [0, 0.07, -0.03], scale: [0.37, 0.34, 0.37], turn: [-0.12, 0, 0] }),
      part(new THREE.TorusGeometry(0.355, 0.065, 8, 22), chalk, { at: [0, 0.09, -0.02], turn: [Math.PI / 2 - 0.12, 0, 0] }),
      part(ball, chalk, { at: [0, 0.44, -0.08], scale: [0.11, 0.11, 0.11] }),
    );

    this.weapon = new THREE.Group(); b.add(this.weapon); // its +y runs from the grip to the bell
    this.weapon.add(part(new THREE.CylinderGeometry(0.055, 0.065, 1.5, 8), wood, { at: [0, 0.5, 0] }));
    this.bell = new THREE.Group(); this.bell.position.y = 1.35; this.weapon.add(this.bell);
    this.bell.add(
      part(bellGeometry(), bronze, { turn: [Math.PI, 0, 0], scale: [1.05, 1.05, 1.05] }),
      part(ball, leather, { at: [0, 0.42, 0], scale: [0.14, 0.14, 0.14] }),
      part(new THREE.TorusGeometry(0.44, 0.045, 6, 24), wood, { at: [0, 0.12, 0], turn: [Math.PI / 2, 0, 0], ink: false }),
    );
    this.hands = [-1, 1].map(() => { const m = part(ball, leather, { scale: [0.15, 0.15, 0.15] }); b.add(m); return m; });
    this.arms = [arm(this, coat, 0.13), arm(this, coat, 0.13)];
    this.pose = { yaw: 2.6, pitch: 0.75, x: 0.42, y: 1.02, z: 0.22, twist: 0, lean: 0, crouch: 0, bell: 1 };
    this.tip = new THREE.Vector3(); this.neck = new THREE.Vector3();
  }

  /** Target pose for what the fighter is doing, plus how fast to get there. */
  target(f, ability, time) {
    const idle = { yaw: 2.55, pitch: 0.7 + Math.sin(time * 2.6) * 0.04, x: 0.42, y: 1.02, z: 0.2, twist: 0, lean: 0.03, crouch: Math.sin(time * 2.6) * 0.02, bell: 1, rate: 12 };
    if (!f.act || !ability) return idle;
    const { phase, t } = f.act, side = f.act.flip ? -1 : 1;
    if (ability.kind === "arc") {
      const ready = { ...idle, yaw: 2.15 * side, pitch: 0.05, x: 0.2 * side, y: 0.95, z: 0.3, twist: 0.75 * side, lean: -0.08, crouch: 0.1, rate: 20 };
      // The bell starts moving just before the hit, so it's at the target when hit-stop freezes the frame.
      const contact = { ...ready, yaw: 0.1 * side, twist: 0, lean: 0.24, crouch: 0.16, rate: 60 }, lead = ability.windup - SWING_LEAD;
      if (phase === "windup") return t < lead ? ready : { ...contact, snap: true, from: ready, k: ((t - lead) / SWING_LEAD) ** 1.5 };
      const through = { ...contact, yaw: -2.0 * side, twist: -0.8 * side, snap: true, from: contact, k: ease((phase === "active" ? t : ability.active + t) / 0.14) };
      return phase === "recover" && t > ability.recover * 0.6 ? { ...idle, rate: 14 } : through;
    }
    if (ability.kind === "charge") {
      if (phase === "windup") return { ...idle, yaw: 2.9, pitch: -0.12, x: 0.3, y: 0.75, z: 0, twist: 0.6, lean: 0.35, crouch: 0.34, rate: 18 };
      return { ...idle, yaw: phase === "active" ? 0.15 : -0.1, pitch: phase === "active" ? 0.05 : 1.05, x: 0.1, y: 1.0, z: 0.5, twist: -0.3, lean: phase === "active" ? 0.45 : -0.2, crouch: 0.1, rate: 34 };
    }
    if (ability.kind === "leap") {
      if (phase === "recover") return { ...idle, yaw: 0, pitch: -0.45, x: 0, y: 0.9, z: 0.55, lean: 0.5, crouch: 0.4, rate: 50 };
      return { ...idle, yaw: 0, pitch: phase === "active" && t > ability.active * 0.75 ? 0.2 : 2.1, x: 0, y: 1.5, z: 0.1, lean: phase === "active" ? -0.25 : 0.3, crouch: phase === "windup" ? 0.4 : -0.05, rate: 26 };
    }
    if (ability.kind === "brace") {
      if (phase === "active") return { ...idle, yaw: 0, pitch: 0.55, x: 0, y: 0.42, z: 0.32, lean: 0.16, crouch: 0.32 + Math.sin(time * 40) * 0.01, bell: 1.55, rate: 40 };
      return { ...idle, yaw: 0, pitch: 0.4, x: 0, y: 1, z: 0.6, lean: -0.1, bell: 1.2, rate: 25 };
    }
    if (phase === "windup") return { ...idle, yaw: 0, pitch: 1.55 + Math.sin(time * 45) * 0.05, x: 0, y: 1.75, z: 0.1, lean: -0.22, crouch: -0.12, bell: 1.15, rate: 22 };
    return { ...idle, yaw: 0, pitch: -0.3, x: 0, y: 1, z: 0.6, lean: 0.45, crouch: 0.35, rate: 40 };
  }
}

class RoundedPlate extends THREE.CylinderGeometry { constructor() { super(0.15, 0.15, 0.08, 14); this.rotateX(Math.PI / 2); } }

/** Old Sack, the practice dummy: a feed sack on a post with a bucket for a head. */
export class DummyRig extends Rig {
  constructor() {
    super();
    const sack = this.paint(COLORS.sack), tin = this.paint(COLORS.tin), wood = this.paint(COLORS.wood), rope = this.paint(0x8a5a34), glove = this.paint(COLORS.teams[1]);
    const ink = toon(0x1d1113), b = this.body;
    b.add(
      part(new THREE.CylinderGeometry(0.42, 0.58, 0.24, 14), wood, { at: [0, 0.13, 0] }), part(new THREE.CylinderGeometry(0.1, 0.1, 0.6, 8), wood, { at: [0, 0.45, 0] }),
      part(new THREE.LatheGeometry([[0.001, 0.5], [0.4, 0.52], [0.6, 0.75], [0.58, 1.05], [0.42, 1.36], [0.24, 1.48], [0.001, 1.5]].map(([x, y]) => new THREE.Vector2(x, y)), 18), sack),
      part(new THREE.TorusGeometry(0.55, 0.05, 6, 22), rope, { at: [0, 1.08, 0], turn: [Math.PI / 2, 0, 0] }),
    );
    // A patched target on the belly, because he's asking for it.
    b.add(part(new THREE.CylinderGeometry(0.27, 0.27, 0.04, 18).rotateX(Math.PI / 2), this.paint(COLORS.chalk), { at: [0, 0.86, 0.58], ink: false }), part(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 14).rotateX(Math.PI / 2), this.paint(COLORS.clay), { at: [0, 0.86, 0.6], ink: false }));
    this.head = new THREE.Group(); this.head.position.set(0, 1.8, 0); b.add(this.head);
    this.head.add(
      part(new THREE.CylinderGeometry(0.31, 0.4, 0.62, 18), tin), part(new THREE.TorusGeometry(0.4, 0.05, 6, 22), tin, { at: [0, -0.3, 0], turn: [Math.PI / 2, 0, 0] }),
      part(ball, ink, { at: [-0.14, 0.06, 0.34], scale: [0.06, 0.1, 0.04], ink: false }), part(ball, ink, { at: [0.14, 0.06, 0.34], scale: [0.06, 0.1, 0.04], ink: false }),
      part(new THREE.TorusGeometry(0.17, 0.032, 6, 14, Math.PI), ink, { at: [0, -0.06, 0.35], turn: [-0.12, 0, Math.PI], ink: false }),
    );
    this.hands = [-1, 1].map((s) => { const m = part(ball, glove, { scale: [0.2, 0.2, 0.2] }); b.add(m); return m; });
    this.arms = [arm(this, wood, 0.065), arm(this, wood, 0.065)];
    this.brick = part(new THREE.BoxGeometry(0.5, 0.26, 0.28), this.paint(COLORS.stone)); b.add(this.brick);
    this.wind = 0; this.tip = new THREE.Vector3(); this.neck = new THREE.Vector3();
  }
  update(f, at, ability, dt, time) {
    this.base(f, at, dt, time);
    if (f.freeze > 0 && !f.dead) dt = 0;
    const speed = Math.hypot(f.vx, f.vz), up = f.act?.phase === "windup";
    this.walk += dt * (speed > 0.4 ? 9 : 0);
    if (!f.launched && !f.dead && !f.fall) { this.body.position.y += Math.abs(Math.sin(this.walk)) * 0.28 * Math.min(1, speed) * Math.min(1, dt * 20); this.body.rotation.z += Math.sin(this.walk) * 0.09 * Math.min(1, speed); }
    this.wind = mix(this.wind, up ? 1 : 0, 1 - Math.exp(-(up ? 9 : 30) * dt));
    const flail = f.launched || f.fall || f.stun > 0 ? Math.sin(time * 26) * 0.35 : 0;
    this.hands[0].position.set(-0.86, 1.05 + flail + Math.sin(time * 2.2) * 0.04, 0.12);
    this.hands[1].position.set(mix(0.86, 0.5, this.wind), mix(1.05 - flail, 2.05, this.wind), mix(f.act ? 0.75 : 0.12, -0.45, this.wind));
    this.arms[0](new THREE.Vector3(-0.42, 1.18, 0), this.hands[0].position, new THREE.Vector3(0, -1, -0.3), 0.3);
    this.arms[1](new THREE.Vector3(0.42, 1.18, 0), this.hands[1].position, new THREE.Vector3(1, 0, -0.5), 0.45);
    this.brick.visible = up; this.brick.position.copy(this.hands[1].position).add(new THREE.Vector3(0, 0.28, 0));
    this.head.rotation.set(f.stun > 0 ? Math.sin(time * 9) * 0.3 : -this.wind * 0.2, 0, f.stun > 0 ? Math.cos(time * 9) * 0.3 : Math.sin(time * 1.7) * 0.05);
  }
}
