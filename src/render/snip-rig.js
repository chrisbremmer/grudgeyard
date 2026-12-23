// Snip, the tailor: quick and narrow, fencing with one half of a giant pair of shears.
import * as THREE from "three";
import { toon, part, COLORS } from "./toon.js";
import { PersonRig, arm, ball, SWING_LEAD } from "./rig.js";

const turned = (points, sides = 18) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), sides);

/** One shear blade: flat, with a straight cutting edge and a curved back. */
function bladeGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.1, 0); s.lineTo(-0.1, 1.05); s.quadraticCurveTo(-0.08, 1.3, 0.1, 1.5); s.quadraticCurveTo(0.2, 0.9, 0.13, 0); s.lineTo(-0.1, 0);
  return new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -0.025);
}

export class SnipRig extends PersonRig {
  constructor(team) {
    super();
    this.build = { foot: 0.2, head: 1.7, shoulder: 0.38, shoulderY: 1.3, hands: -0.2, neck: 0.5, tip: 1.85 };
    const coat = this.paint(COLORS.teams[team]), dark = this.paint(COLORS.teamsDark[team]), skin = this.paint(0x7d4a35), chalk = this.paint(COLORS.chalk);
    const ribbon = this.paint(0xffb52e), steel = this.paint(0xc9d3d6), hair = this.paint(0x2d1a20), ink = toon(0x1d1113), b = this.body;

    this.feet = [-1, 1].map((s) => { const m = part(ball, hair, { at: [s * 0.2, 0.13, 0.05], scale: [0.13, 0.13, 0.27] }); this.root.add(m); return m; });
    this.torso = new THREE.Group(); b.add(this.torso);
    this.torso.add(
      part(turned([[0.001, 0.36], [0.3, 0.3], [0.36, 0.42], [0.27, 0.86], [0.001, 0.86]]), dark), // breeches
      part(ball, coat, { at: [0, 1.08, 0], scale: [0.38, 0.42, 0.31] }),
      part(ball, chalk, { at: [0, 1.4, 0.06], scale: [0.27, 0.12, 0.25] }), // ruff
      part(new THREE.TorusGeometry(0.31, 0.055, 8, 22), ribbon, { at: [0, 0.86, 0], turn: [Math.PI / 2, 0, 0] }),
      part(ball, coat, { at: [-0.37, 1.32, 0], scale: [0.19, 0.17, 0.19] }), part(ball, coat, { at: [0.37, 1.32, 0], scale: [0.19, 0.17, 0.19] }),
    );
    // Short coat tails and a long measuring tape, which stream behind when moving.
    this.tails = [-1, 1].map((s) => { const m = part(ball, coat, { at: [s * 0.16, 0.72, -0.3], scale: [0.14, 0.32, 0.07] }); this.torso.add(m); return m; });
    this.tape = Array.from({ length: 5 }, (_, i) => { const m = part(new THREE.BoxGeometry(0.13, 0.035, 0.24), i % 2 ? ribbon : chalk, { at: [0, 1.3, -0.4 - i * 0.22] }); this.torso.add(m); return m; });

    this.head = new THREE.Group(); this.head.position.set(0, 1.7, 0.06); b.add(this.head);
    this.head.add(
      part(ball, skin, { scale: [0.29, 0.3, 0.28] }), part(ball, skin, { at: [0, -0.03, 0.29], scale: [0.06, 0.06, 0.08] }),
      part(ball, ink, { at: [-0.12, 0.04, 0.25], scale: [0.045, 0.065, 0.04], ink: false }), part(ball, ink, { at: [0.12, 0.04, 0.25], scale: [0.045, 0.065, 0.04], ink: false }),
      part(ball, hair, { at: [0, 0.1, -0.08], scale: [0.32, 0.28, 0.29] }),
      part(ball, ribbon, { at: [0.05, 0.39, -0.03], scale: [0.25, 0.16, 0.23], turn: [0, 0, -0.2] }), // a pincushion for a hat
    );
    for (const [x, z, lean] of [[-0.06, 0.05, 0.3], [0.1, -0.08, -0.25], [0.15, 0.09, -0.5]]) {
      const pin = new THREE.Group(); pin.position.set(x, 0.5, z); pin.rotation.z = lean;
      pin.add(part(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 5), steel, { at: [0, 0.08, 0], ink: false }), part(ball, chalk, { at: [0, 0.22, 0], scale: [0.05, 0.05, 0.05] }));
      this.head.add(pin);
    }

    this.weapon = new THREE.Group(); b.add(this.weapon);
    this.bell = new THREE.Group(); this.weapon.add(this.bell);
    this.bell.add(part(bladeGeometry(), steel, { at: [0, 0.32, 0] }), part(ball, ribbon, { at: [0, 0.3, 0], scale: [0.12, 0.09, 0.1] }), part(new THREE.TorusGeometry(0.17, 0.05, 8, 18), dark, { at: [0, -0.02, 0] }));
    this.hands = [-1, 1].map(() => { const m = part(ball, chalk, { scale: [0.11, 0.11, 0.11] }); b.add(m); return m; });
    this.arms = [arm(this, coat, 0.085), arm(this, coat, 0.085)];
    this.tall = 2.75; this.crownY = 0.6;
    this.pose = { yaw: 0.2, pitch: 0.4, x: 0.35, y: 0.95, z: 0.4, twist: 0, lean: 0, crouch: 0, bell: 1 };
    this.tip = new THREE.Vector3(); this.neck = new THREE.Vector3();
  }

  target(f, ability, time) {
    const bob = Math.sin(time * 5);
    const idle = { yaw: -0.15, pitch: 0.45 + bob * 0.05, x: 0.3, y: 0.95, z: 0.42, twist: 0.45, lean: 0.08, crouch: 0.07 + bob * 0.03, bell: 1, rate: 16 };
    if (!f.act || !ability) return idle;
    const { phase, t } = f.act, up = phase === "windup", side = f.act.flip ? -1 : 1;
    if (ability.kind === "arc") {
      const ready = { ...idle, yaw: 1.7 * side, pitch: 0.15, x: 0.25 * side, y: 1.05, z: 0.15, twist: 0.6 * side, lean: -0.05, rate: 34 };
      const contact = { ...ready, yaw: 0.05 * side, pitch: 0, z: 0.6, twist: -0.1 * side, lean: 0.3, rate: 70 }, lead = ability.windup - SWING_LEAD;
      if (up) return t < lead ? ready : { ...contact, snap: true, from: ready, k: ((t - lead) / SWING_LEAD) ** 1.4 };
      return { ...contact, yaw: -1.4 * side, twist: -0.6 * side, rate: 30 };
    }
    if (ability.kind === "charge") return up // coiled like a spring, then all in one line
      ? { ...idle, yaw: 0, pitch: 0.1, x: 0.32, y: 0.95, z: -0.2, twist: 1.1, lean: -0.1, crouch: 0.38, rate: 26 }
      : { ...idle, yaw: phase === "active" ? 0 : Math.PI * 0.8, pitch: 0, x: 0.1, y: 1.05, z: 0.75, twist: -0.4, lean: phase === "active" ? 0.6 : 0.1, crouch: 0.2, rate: 60 };
    if (ability.kind === "leap") return { ...idle, yaw: Math.PI * 0.9, pitch: 0.1, x: 0.3, y: 0.7, z: -0.1, lean: 0.55, crouch: 0.45, rate: 50 };
    if (ability.kind === "brace") return phase === "active"
      ? { ...idle, yaw: 0.9, pitch: 1.35 + Math.sin(time * 38) * 0.02, x: 0.05, y: 0.85, z: 0.5, twist: 0.2, lean: -0.14, crouch: 0.1, bell: 1.25, rate: 60 }
      : { ...idle, yaw: -0.4, pitch: 0, x: 0, y: 1.05, z: 0.6, lean: 0.35, bell: 1.15, rate: 45 };
    return up // Ribbons: gathers in, then spins
      ? { ...idle, yaw: 2.4, pitch: 0.05, x: 0.4, y: 1, z: 0, twist: 1.2, lean: 0.15, crouch: 0.35, rate: 24 }
      : { ...idle, yaw: 1.5, pitch: 0.05, x: 0.45, y: 1.05, z: 0.1, lean: 0.12, bell: 1.2, rate: 50 };
  }

  update(f, at, ability, dt, time) {
    const spin = ability?.kind === "flurry" && f.act.phase === "active";
    this.body.rotation.y = spin ? this.body.rotation.y - dt * 27 : 0;
    super.update(f, at, ability, dt, time);
    const drag = Math.min(1, Math.hypot(f.vx + f.kx, f.vz + f.kz) / 6);
    this.tails.forEach((m, i) => { m.rotation.x = 0.25 + drag * 0.95 + Math.sin(time * 12 + i) * 0.1 * drag; m.position.z = -0.27 - drag * 0.16; });
    this.tape.forEach((m, i) => {
      m.position.set(Math.sin(time * 9 - i * 0.8) * 0.06 * i * (0.35 + drag), 1.32 - (1 - drag) * (i + 1) * 0.17 + Math.cos(time * 8 - i) * 0.04 * drag, -0.34 - i * (0.05 + drag * 0.18));
      m.rotation.x = (1 - drag) * 1.25;
    });
  }
}
