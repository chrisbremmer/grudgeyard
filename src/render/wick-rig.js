// Wick, the lamplighter: a thin figure in a tall hat, with a hooked pole and a lantern that never goes out.
import * as THREE from "three";
import { toon, part, COLORS } from "./toon.js";
import { PersonRig, arm, ball } from "./rig.js";

const glow = (color) => new THREE.MeshBasicMaterial({ color, fog: false });
const turned = (points, sides = 18) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), sides);

export class WickRig extends PersonRig {
  constructor(team) {
    super();
    this.build = { foot: 0.22, head: 1.86, shoulder: 0.42, shoulderY: 1.42, hands: 0.55, neck: 1, tip: 1.75 };
    const coat = this.paint(COLORS.teams[team]), dark = this.paint(COLORS.teamsDark[team]), skin = this.paint(0xe2a878);
    const chalk = this.paint(COLORS.chalk), soot = this.paint(0x3a2430), iron = this.paint(0x6d6470), wood = this.paint(COLORS.wood), ink = toon(0x1d1113), b = this.body;

    this.feet = [-1, 1].map((s) => { const m = part(ball, soot, { at: [s * 0.22, 0.14, 0.05], scale: [0.15, 0.14, 0.28] }); this.root.add(m); return m; });
    this.torso = new THREE.Group(); b.add(this.torso);
    // A long flared coat, split by a pale scarf that trails behind.
    this.torso.add(
      part(turned([[0.001, 0.26], [0.6, 0.2], [0.63, 0.25], [0.4, 0.78], [0.3, 1.02], [0.001, 1.02]]), coat),
      part(ball, coat, { at: [0, 1.22, 0], scale: [0.42, 0.42, 0.36] }), part(new THREE.TorusGeometry(0.34, 0.06, 8, 22), soot, { at: [0, 0.94, 0], turn: [Math.PI / 2, 0, 0] }),
      part(ball, chalk, { at: [0, 1.56, 0], scale: [0.33, 0.13, 0.31] }),
      part(ball, dark, { at: [-0.4, 1.42, 0], scale: [0.18, 0.15, 0.2] }), part(ball, dark, { at: [0.4, 1.42, 0], scale: [0.18, 0.15, 0.2] }),
    );
    this.scarf = [0, 1, 2].map((i) => { const m = part(ball, chalk, { at: [0.1, 1.5, -0.35 - i * 0.24], scale: [0.13 - i * 0.02, 0.07, 0.2] }); this.torso.add(m); return m; });

    this.head = new THREE.Group(); this.head.position.set(0, 1.86, 0.06); b.add(this.head);
    const brim = turned([[0.001, 0], [0.56, -0.05], [0.58, 0], [0.3, 0.07], [0.001, 0.09]], 24);
    this.head.add(
      part(ball, skin, { scale: [0.28, 0.31, 0.28] }), part(ball, skin, { at: [0, -0.03, 0.33], scale: [0.06, 0.06, 0.17] }), // a long nose
      part(ball, ink, { at: [-0.11, 0.05, 0.26], scale: [0.04, 0.07, 0.04], ink: false }), part(ball, ink, { at: [0.11, 0.05, 0.26], scale: [0.04, 0.07, 0.04], ink: false }),
      part(brim, dark, { at: [0, 0.15, -0.02], turn: [-0.1, 0, 0] }),
      part(turned([[0.001, 0], [0.31, 0], [0.27, 0.34], [0.33, 0.62], [0.001, 0.64]]), coat, { at: [0, 0.2, -0.04], turn: [-0.14, 0, 0.05] }),
      part(new THREE.TorusGeometry(0.305, 0.05, 8, 22), chalk, { at: [0, 0.27, -0.05], turn: [Math.PI / 2 - 0.14, 0, 0] }),
    );

    this.weapon = new THREE.Group(); b.add(this.weapon);
    this.weapon.add(part(new THREE.CylinderGeometry(0.04, 0.05, 2.1, 8), wood, { at: [0, 0.65, 0] }), part(new THREE.TorusGeometry(0.2, 0.045, 8, 16, Math.PI * 1.25), iron, { at: [0.17, 1.72, 0], turn: [0, 0, -0.5] }));
    this.bell = new THREE.Group(); this.bell.position.set(0, 1.36, 0.02); this.weapon.add(this.bell); // the lantern
    this.flame = new THREE.Mesh(ball, glow(0xffe03d)); this.flame.scale.set(0.15, 0.2, 0.15);
    this.bell.add(this.flame, part(new THREE.CylinderGeometry(0.1, 0.24, 0.13, 8), iron, { at: [0, 0.27, 0] }), part(new THREE.CylinderGeometry(0.22, 0.18, 0.09, 8), iron, { at: [0, -0.23, 0] }));
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4; this.bell.add(part(new THREE.CylinderGeometry(0.022, 0.022, 0.46, 5), iron, { at: [Math.cos(a) * 0.19, 0.02, Math.sin(a) * 0.19], ink: false })); }
    this.hands = [-1, 1].map(() => { const m = part(ball, soot, { scale: [0.12, 0.12, 0.12] }); b.add(m); return m; });
    this.arms = [arm(this, coat, 0.095), arm(this, coat, 0.095)];
    this.tall = 3.15; this.crownY = 0.92;
    this.pose = { yaw: 0.35, pitch: 1.1, x: 0.4, y: 0.75, z: 0.3, twist: 0, lean: 0, crouch: 0, bell: 1 };
    this.tip = new THREE.Vector3(); this.neck = new THREE.Vector3();
  }

  target(f, ability, time) {
    const sway = Math.sin(time * 2.1);
    const idle = { yaw: 0.35, pitch: 1.12 + sway * 0.04, x: 0.42, y: 0.72, z: 0.28, twist: 0, lean: 0.06, crouch: sway * 0.02, bell: 1, rate: 12 };
    if (!f.act || !ability) return idle;
    const { phase, t } = f.act, up = phase === "windup", side = f.act.flip ? -1 : 1;
    if (f.act.id === "ember") return up
      ? { ...idle, yaw: 1.1 * side, pitch: 1.5, x: 0.25 * side, y: 0.95, z: 0, twist: 0.5 * side, lean: -0.12, bell: 1.25, rate: 22 }
      : { ...idle, yaw: -0.35 * side, pitch: 0.1, x: 0.15 * side, y: 1.0, z: 0.4, twist: -0.4 * side, lean: 0.26, bell: 0.8, rate: 45 };
    if (ability.kind === "throw") return up // the hook goes back over the shoulder, then the whole body follows it
      ? { ...idle, yaw: 0, pitch: 2.35, x: 0.25, y: 1.25, z: -0.05, twist: 0.45, lean: -0.24, crouch: 0.14, rate: 20 }
      : { ...idle, yaw: 0, pitch: phase === "active" ? 0 : 0.7, x: 0.12, y: 1.05, z: 0.55, twist: -0.3, lean: phase === "active" ? 0.42 : -0.24, crouch: 0.16, rate: phase === "active" ? 60 : 14 };
    if (ability.kind === "leap") return { ...idle, yaw: Math.PI, pitch: 0.25, x: 0.3, y: 0.85, z: 0, lean: 0.6, crouch: 0.3, bell: 1.1, rate: 40 };
    if (ability.kind === "flare") return up
      ? { ...idle, yaw: 0, pitch: 0.6, x: 0, y: 0.5, z: 0.4, lean: 0.3, crouch: 0.35, bell: 0.7, rate: 30 }
      : { ...idle, yaw: 0, pitch: 1.5, x: 0, y: 1.35, z: 0.2, lean: -0.22, crouch: -0.1, bell: 1.9, rate: 55 };
    return up // Wildfire: winds the lantern overhead, then drags it along the ground
      ? { ...idle, yaw: Math.sin(t * 16) * 0.5, pitch: 1.6, x: 0, y: 1.45, z: 0.1, lean: -0.25, crouch: -0.08, bell: 1.5 + t, rate: 24 }
      : { ...idle, yaw: 0, pitch: -0.35, x: 0, y: 0.95, z: 0.6, lean: 0.5, crouch: 0.35, bell: 1.3, rate: 45 };
  }

  update(f, at, ability, dt, time) {
    super.update(f, at, ability, dt, time);
    this.flame.scale.set(0.15, 0.2 + Math.sin(time * 23) * 0.025, 0.15);
    const drag = Math.min(1, Math.hypot(f.vx, f.vz) / 6);
    this.scarf.forEach((m, i) => { m.position.y = 1.5 - (1 - drag) * i * 0.17 + Math.sin(time * 9 - i) * 0.05 * (0.3 + drag); m.position.x = 0.1 + Math.sin(time * 7 - i * 0.9) * 0.05 * i; });
  }
}

export function emberMesh() {
  const g = new THREE.Group(), core = new THREE.Mesh(ball, glow(0xfff1a8)), shell = part(ball, glow(0xff8a1f), { scale: [0.27, 0.27, 0.4] });
  core.scale.set(0.17, 0.17, 0.24); core.position.set(0, 0.17, 0.1); g.add(shell, core);
  return g;
}
export function hookMesh() {
  const g = new THREE.Group(), iron = toon(0x8c8290);
  g.add(part(new THREE.TorusGeometry(0.3, 0.075, 8, 18, Math.PI * 1.3), iron, { turn: [Math.PI / 2, 0, -0.6] }));
  const chain = part(new THREE.BoxGeometry(0.075, 0.075, 1), iron); g.add(chain); g.userData.chain = chain;
  return g;
}
