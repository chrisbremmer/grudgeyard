// Mortar, the bricklayer: as wide as a door, with a trowel the size of a shovel and a hod of bricks.
import * as THREE from "three";
import { toon, part, COLORS } from "./toon.js";
import { PersonRig, arm, ball } from "./rig.js";

const turned = (points, sides = 18) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), sides);

function trowelGeometry() {
  const s = new THREE.Shape(); s.moveTo(-0.34, 0); s.quadraticCurveTo(-0.36, 0.38, 0, 0.92); s.quadraticCurveTo(0.36, 0.38, 0.34, 0); s.quadraticCurveTo(0, -0.12, -0.34, 0);
  return new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.035);
}

export class MortarRig extends PersonRig {
  constructor(team) {
    super();
    this.build = { foot: 0.34, head: 1.6, shoulder: 0.68, shoulderY: 1.18, hands: 0.45, neck: 0.95, tip: 1.9 };
    const coat = this.paint(COLORS.teams[team]), dark = this.paint(COLORS.teamsDark[team]), skin = this.paint(0xc98a62), chalk = this.paint(COLORS.chalk);
    const leather = this.paint(0x6b3426), brick = this.paint(0xd9603f), steel = this.paint(0xb9c4c6), wood = this.paint(COLORS.wood), ink = toon(0x1d1113), b = this.body;

    this.feet = [-1, 1].map((s) => { const m = part(ball, leather, { at: [s * 0.34, 0.18, 0.05], scale: [0.25, 0.18, 0.33] }); this.root.add(m); return m; });
    this.torso = new THREE.Group(); b.add(this.torso);
    this.torso.add(
      part(turned([[0.001, 0.26], [0.7, 0.22], [0.76, 0.34], [0.72, 0.72], [0.66, 0.98], [0.001, 1]]), dark),
      part(ball, coat, { at: [0, 1.05, 0], scale: [0.76, 0.5, 0.58] }),
      part(new THREE.BoxGeometry(0.74, 0.72, 0.12), chalk, { at: [0, 0.72, 0.62], turn: [-0.06, 0, 0] }), // apron
      part(new THREE.BoxGeometry(0.3, 0.2, 0.1), leather, { at: [0, 0.6, 0.71] }),
      part(ball, coat, { at: [-0.7, 1.2, 0], scale: [0.29, 0.25, 0.29] }), part(ball, coat, { at: [0.7, 1.2, 0], scale: [0.29, 0.25, 0.29] }),
    );
    // The hod: a square crate on the back, so the outline is unmistakable from above.
    const hod = new THREE.Group(); hod.position.set(0, 1.18, -0.62); hod.rotation.x = -0.12; this.torso.add(hod);
    hod.add(part(new THREE.BoxGeometry(1, 0.72, 0.44), wood));
    this.load = [[-0.27, 0.42, 0.02], [0.24, 0.44, -0.03], [-0.02, 0.62, 0]].map(([x, y, z], i) => { const m = part(new THREE.BoxGeometry(0.44, 0.22, 0.28), brick, { at: [x, y, z], turn: [0, i * 0.35 - 0.3, i === 2 ? 0.12 : 0] }); hod.add(m); return m; });

    this.head = new THREE.Group(); this.head.position.set(0, 1.6, 0.2); b.add(this.head);
    this.head.add(
      part(ball, skin, { scale: [0.34, 0.32, 0.32] }), part(ball, skin, { at: [0, -0.03, 0.34], scale: [0.12, 0.09, 0.09] }),
      part(ball, ink, { at: [-0.14, 0.06, 0.28], scale: [0.045, 0.06, 0.04], ink: false }), part(ball, ink, { at: [0.14, 0.06, 0.28], scale: [0.045, 0.06, 0.04], ink: false }),
      part(new THREE.BoxGeometry(0.42, 0.075, 0.08), leather, { at: [0, 0.16, 0.29], turn: [-0.1, 0, 0] }), // one very stern eyebrow
      part(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), coat, { at: [0, 0.13, -0.02], scale: [0.39, 0.25, 0.39] }),
      part(ball, coat, { at: [0, 0.14, 0.3], scale: [0.29, 0.05, 0.2] }), // cap and peak
      part(ball, chalk, { at: [0.33, 0.06, -0.02], scale: [0.05, 0.05, 0.2] }), // a stick of chalk behind the ear
    );

    this.weapon = new THREE.Group(); b.add(this.weapon);
    this.weapon.add(part(new THREE.CylinderGeometry(0.07, 0.08, 1.25, 8), wood, { at: [0, 0.35, 0] }));
    this.bell = new THREE.Group(); this.bell.position.y = 1; this.weapon.add(this.bell);
    this.bell.add(part(trowelGeometry(), steel, { scale: [1.15, 1.05, 1.15] }), part(ball, leather, { at: [0, -0.02, 0], scale: [0.13, 0.13, 0.13] }));
    this.hands = [-1, 1].map(() => { const m = part(ball, leather, { scale: [0.18, 0.18, 0.18] }); b.add(m); return m; });
    this.arms = [arm(this, skin, 0.15), arm(this, skin, 0.15)];
    this.tall = 2.6; this.crownY = 0.45;
    this.pose = { yaw: 1.2, pitch: 0.6, x: 0.3, y: 0.8, z: 0.55, twist: 0, lean: 0, crouch: 0, bell: 1 };
    this.tip = new THREE.Vector3(); this.neck = new THREE.Vector3();
  }

  target(f, ability, time) {
    const breath = Math.sin(time * 2);
    const idle = { yaw: 1.15, pitch: 0.75 + breath * 0.03, x: 0.35, y: 0.78, z: 0.5, twist: 0, lean: 0.05, crouch: breath * 0.02, bell: 1, rate: 11 };
    if (!f.act || !ability) return idle;
    const { phase, t } = f.act, up = phase === "windup", side = f.act.flip ? -1 : 1;
    if (ability.kind === "scatter") return up // scoops and flicks
      ? { ...idle, yaw: 1.6 * side, pitch: -0.35, x: 0.35 * side, y: 0.6, z: 0.35, twist: 0.7 * side, lean: 0.2, crouch: 0.2, rate: 24 }
      : { ...idle, yaw: -0.5 * side, pitch: 0.55, x: 0, y: 1.05, z: 0.6, twist: -0.5 * side, lean: -0.05, rate: 40 };
    if (ability.kind === "throw") return up
      ? { ...idle, yaw: 0, pitch: 2.2, x: 0, y: 1.35, z: 0.1, lean: -0.32, crouch: -0.05, rate: 18 }
      : { ...idle, yaw: 0, pitch: -0.45, x: 0, y: 0.8, z: 0.7, lean: 0.5, crouch: 0.38, bell: 1.15, rate: 55 };
    if (ability.kind === "leap") return { ...idle, yaw: 0, pitch: 0.1, x: 0, y: 0.85, z: 0.6, lean: 0.6, crouch: 0.35, rate: 40 };
    if (ability.kind === "raise") return up
      ? { ...idle, yaw: 0, pitch: -0.5, x: 0, y: 0.55, z: 0.6, lean: 0.45, crouch: 0.4, rate: 50 }
      : { ...idle, yaw: 0, pitch: 1.35, x: 0, y: 1.25, z: 0.55, lean: -0.25, crouch: -0.08, rate: 45 };
    return up
      ? { ...idle, yaw: Math.sin(t * 22) * 0.3, pitch: 1.6, x: 0, y: 1.6, z: 0.15, lean: -0.25, crouch: -0.1, bell: 1.2 + t * 0.6, rate: 22 }
      : { ...idle, yaw: 0, pitch: -0.3, x: 0, y: 0.8, z: 0.7, lean: 0.5, crouch: 0.4, bell: 1.2, rate: 45 };
  }
}

export function stoneMesh() { return part(new THREE.DodecahedronGeometry(0.24), toon(COLORS.stone)); }

/** A moving heap of clay: big enough to read as a shove, low enough to see over. */
export function waveMesh(size) {
  const g = new THREE.Group(), clay = toon(0xc93b26), pale = toon(COLORS.stone);
  for (let i = 0; i < 7; i++) {
    const across = (i / 6 - 0.5) * 2, tall = 0.55 + (1 - Math.abs(across)) * 0.6;
    g.add(part(new THREE.BoxGeometry(size * 0.42, tall, 0.5), i % 3 === 1 ? pale : clay, { at: [across * size, tall * 0.4, -Math.abs(across) * 0.55], turn: [0.35, across * -0.5, across * 0.25] }));
  }
  return g;
}

/** Freshly laid wall: rises out of the ground, one brick course behind the next. */
export function laidWall(length) {
  const g = new THREE.Group(), n = Math.max(3, Math.round(length / 0.7)), size = length / n;
  for (let row = 0; row < 3; row++) for (let i = 0; i < n + (row % 2); i++) {
    const from = Math.max(0, (i - (row % 2) / 2) * size), to = Math.min(length, (i + 1 - (row % 2) / 2) * size);
    const m = part(new THREE.BoxGeometry(to - from - 0.05, 0.42, 0.52), toon((i + row) % 4 ? 0xd9603f : 0xf08a5c), { at: [(from + to) / 2 - length / 2, 0.22 + row * 0.44, 0], turn: [0, (Math.random() - 0.5) * 0.09, 0] });
    m.userData = { y: m.position.y, wait: row * 0.05 + Math.random() * 0.04 }; g.add(m);
  }
  return g;
}
