// The two things a match adds to the yard: the bell everyone fights over, and the line that closes in.
import * as THREE from "three";
import { bellGeometry } from "./rig.js";
import { toon, part, COLORS } from "./toon.js";
import { bellReach, TIMES } from "../match/rules.js";

export class MatchView {
  constructor(scene, yard) {
    this.scene = scene; this.group = new THREE.Group(); scene.add(this.group);
    this.reach = bellReach(yard); this.rise = 0; this.swing = 0;
    const { x, z } = yard.bell, overPit = yard.pits.some((p) => Math.hypot(p.x - x, p.z - z) < p.r);
    this.bell = new THREE.Group(); this.bell.position.set(x, 0, z);
    this.bell.add(part(bellGeometry(), toon(COLORS.bronze), { scale: [1.15, 1.15, 1.15] }), part(new THREE.TorusGeometry(0.61, 0.05, 6, 28), toon(COLORS.bronzeDark), { at: [0, -0.33, 0], turn: [Math.PI / 2, 0, 0] }));
    this.height = overPit ? 1.9 : 1.5;
    const flat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(this.reach - 0.13, this.reach, 56).rotateX(-Math.PI / 2), flat(COLORS.bronze, 0.9));
    this.fill = new THREE.Mesh(new THREE.BufferGeometry(), flat(COLORS.chalk, 0.75)); this.filled = -1;
    this.ring.position.set(x, 0.06, z); this.fill.position.set(x, 0.07, z);

    const shape = new THREE.Shape(yard.outline.map(([px, pz]) => new THREE.Vector2(px, -pz)));
    for (const p of yard.pits) shape.holes.push(new THREE.Path().absarc(p.x, -p.z, p.r, 0, Math.PI * 2, true));
    this.zone = new THREE.Mesh(new THREE.ShapeGeometry(shape, 24).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { centre: { value: new THREE.Vector2() }, size: { value: new THREE.Vector2(1, 1) }, time: { value: 0 } },
      vertexShader: "varying vec2 at; void main() { at = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec2 at; uniform vec2 centre, size; uniform float time;
        void main() {
          float d = length((at - centre) / size), edge = (d - 1.0) * min(size.x, size.y);
          if (edge < -0.12) discard;
          float stripe = step(0.5, fract((at.x + at.y) * 0.55 - time * 0.35));
          vec3 ink = vec3(0.16, 0.03, 0.06), hot = vec3(1.0, 0.78, 0.12);
          gl_FragColor = edge < 0.14 ? vec4(hot, 1.0) : vec4(mix(ink, vec3(0.5, 0.05, 0.05), stripe), 0.66);
        }`,
    }));
    this.zone.position.y = 0.05; this.zone.visible = false;
    this.group.add(this.bell, this.ring, this.fill, this.zone);
  }

  /** owner is 0 for you, 1 for them. */
  update(match, zone, me, dt, time) {
    const b = match.bell, soon = !b.up && b.wait < 3 && match.phase === "fight", up = b.up && match.phase === "fight";
    this.rise += ((up ? 1 : 0) - this.rise) * (1 - Math.exp(-(up ? 9 : 16) * dt));
    const pull = b.owner === null ? 0 : b.hold / TIMES.bellHold;
    this.swing += dt * (2 + pull * 16);
    this.bell.visible = this.rise > 0.03;
    this.bell.position.y = -1.2 + this.rise * (1.2 + this.height) + Math.sin(time * 2) * 0.07;
    this.bell.rotation.z = Math.sin(this.swing) * (0.07 + pull * 0.4);
    this.bell.scale.setScalar(0.4 + this.rise * 0.6);
    this.ring.visible = up || soon;
    this.ring.material.opacity = up ? 0.95 : 0.35 + Math.sin(time * 9) * 0.2;
    const step = up && pull > 0 ? Math.ceil(pull * 40) : 0;
    if (step !== this.filled) {
      this.filled = step; this.fill.geometry.dispose(); this.fill.visible = step > 0;
      if (step) this.fill.geometry = new THREE.RingGeometry(this.reach - 0.42, this.reach - 0.13, 56, 1, Math.PI / 2, -Math.PI * 2 * step / 40).rotateX(-Math.PI / 2);
    }
    this.fill.material.color.set(b.owner === me ? COLORS.teams[0] : COLORS.teams[1]);
    this.zone.visible = !!zone;
    if (zone) { const u = this.zone.material.uniforms; u.centre.value.set(zone.x, zone.z); u.size.value.set(zone.rx, zone.rz); u.time.value = time; }
  }
  dispose() { this.scene.remove(this.group); this.group.traverse((o) => o.geometry?.dispose()); }
}
