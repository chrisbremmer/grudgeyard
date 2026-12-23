// Short-lived visuals: dust, shards, rings, weapon trails and the warnings painted on the floor.
import * as THREE from "three";
import { COLORS } from "./toon.js";

const rnd = (a, b) => a + Math.random() * (b - a);
const flat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, fog: false });
const LIMIT = 420;

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.bits = [];
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ fog: false }), LIMIT);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    scene.add(this.mesh);
    this.rings = Array.from({ length: 14 }, () => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2), flat(COLORS.chalk));
      m.visible = false; scene.add(m); return { m, t: 1, life: 1 };
    });
    this.flashes = Array.from({ length: 6 }, () => {
      const m = new THREE.Mesh(starGeometry(), flat(COLORS.chalk)); m.visible = false; scene.add(m); return { m, t: 1, life: 1 };
    });
  }

  #bit(o) { if (this.bits.length >= LIMIT) this.bits.shift(); this.bits.push({ t: 0, g: 0, drag: 2, grow: 0, stretch: 0, ...o, color: new THREE.Color(o.color) }); }

  dust(x, z, count, { speed = 3, size = 0.3, dx = 0, dz = 0, color = 0xffb08a, y = 0.15 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = rnd(0, 6.28), v = rnd(0.3, 1) * speed;
      this.#bit({ x: x + rnd(-0.2, 0.2), y, z: z + rnd(-0.2, 0.2), vx: Math.cos(a) * v + dx * speed, vy: rnd(0.4, 1.8), vz: Math.sin(a) * v + dz * speed, size: rnd(0.5, 1) * size, life: rnd(0.3, 0.6), drag: 5, color });
    }
  }
  sparks(x, y, z, count, { speed = 11, color = COLORS.bronze, dx = 0, dz = 0, size = 0.1 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = rnd(0, 6.28), v = rnd(0.35, 1) * speed;
      this.#bit({ x, y, z, vx: Math.cos(a) * v + dx * speed * 0.8, vy: rnd(1, 7), vz: Math.sin(a) * v + dz * speed * 0.8, g: 20, size: rnd(0.6, 1.2) * size, life: rnd(0.22, 0.45), drag: 1.5, stretch: 0.055, color });
    }
  }
  shards(x, y, z, count, dx, dz, color = COLORS.stone) {
    for (let i = 0; i < count; i++) this.#bit({ x, y: rnd(0.2, y), z, vx: rnd(-4, 4) + dx * rnd(2, 9), vy: rnd(2, 9), vz: rnd(-4, 4) + dz * rnd(2, 9), g: 26, size: rnd(0.05, 0.14), life: rnd(0.4, 0.8), drag: 0.6, color });
  }
  ring(x, z, radius, { color = COLORS.chalk, life = 0.35, y = 0.08 } = {}) {
    const r = this.rings.find((o) => o.t >= o.life) ?? this.rings[0];
    Object.assign(r, { t: 0, life, radius }); r.m.position.set(x, y, z); r.m.material.color.set(color); r.m.visible = true;
  }
  /** A comic-book burst that faces the camera for a few frames. */
  pow(x, y, z, size, color = COLORS.chalk) {
    const f = this.flashes.find((o) => o.t >= o.life) ?? this.flashes[0];
    Object.assign(f, { t: 0, life: 0.13, size }); f.m.position.set(x, y, z); f.m.material.color.set(color); f.m.visible = true; f.spin = rnd(0, 6);
  }

  update(dt, camera) {
    this.bits = this.bits.filter((b) => (b.t += dt) < b.life);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), dir = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
    this.bits.forEach((b, i) => {
      const slow = Math.exp(-b.drag * dt);
      b.vx *= slow; b.vz *= slow; b.vy = b.vy * slow - b.g * dt;
      b.x += b.vx * dt; b.y = Math.max(b.g ? -20 : 0.05, b.y + b.vy * dt); b.z += b.vz * dt;
      const k = b.t / b.life, s = b.size * (b.stretch ? 1 - k : Math.sin(Math.min(1, k * 2.2 + 0.25) * Math.PI * 0.5) * (1 - k * k));
      const v = dir.set(b.vx, b.vy, b.vz).length();
      if (b.stretch && v > 0.1) q.setFromUnitVectors(X, dir.divideScalar(v)); else q.identity();
      this.mesh.setMatrixAt(i, m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(s + (b.stretch ? v * b.stretch * (1 - k) : 0), s, s)));
      this.mesh.setColorAt(i, b.color);
    });
    this.mesh.count = this.bits.length;
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
    for (const r of this.rings) {
      if (!r.m.visible) continue;
      r.t += dt; const k = Math.min(1, r.t / r.life);
      r.m.scale.setScalar(Math.max(0.01, r.radius * (1 - (1 - k) ** 3))); r.m.material.opacity = 0.9 * (1 - k); r.m.visible = k < 1;
    }
    for (const f of this.flashes) {
      if (!f.m.visible) continue;
      f.t += dt; const k = Math.min(1, f.t / f.life);
      f.m.quaternion.copy(camera.quaternion); f.m.rotateZ(f.spin); f.m.scale.setScalar(f.size * (0.6 + k * 0.6)); f.m.material.opacity = 1 - k * k; f.m.visible = k < 1;
    }
  }
}

function starGeometry() {
  const s = new THREE.Shape();
  for (let i = 0; i < 18; i++) { const r = i % 2 ? 0.42 : 0.75 + (i % 3) * 0.13, a = i / 18 * Math.PI * 2; s[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r); }
  return new THREE.ShapeGeometry(s);
}

/** The ribbon that follows a swinging bell. */
export class Trail {
  constructor(scene, color) {
    this.n = 26; this.points = [];
    this.geometry = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.n * 6); this.col = new Float32Array(this.n * 8);
    this.geometry.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); this.geometry.setAttribute("color", new THREE.BufferAttribute(this.col, 4));
    const index = []; for (let i = 0; i < this.n - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    this.geometry.setIndex(index);
    this.mesh = new THREE.Mesh(this.geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.mesh.frustumCulled = false; this.color = new THREE.Color(color);
    this.scene = scene; scene.add(this.mesh);
  }
  update(neck, tip, on, dt) {
    for (const p of this.points) p.t += dt;
    if (on) {
      // Space points by distance, so the ribbon is the same length at any frame rate.
      const [head, next] = this.points;
      if (head && next && next.b.distanceTo(tip) < 0.22) { head.a.copy(neck); head.b.copy(tip); head.t = 0; }
      else this.points.unshift({ a: neck.clone(), b: tip.clone(), t: 0 });
    }
    this.points = this.points.filter((p) => p.t < 0.15).slice(0, this.n);
    for (let i = 0; i < this.n; i++) {
      const p = this.points[Math.min(i, this.points.length - 1)], alpha = p && i < this.points.length ? 0.85 * (1 - p.t / 0.15) * (1 - i / this.n) : 0;
      if (p) { p.a.toArray(this.pos, i * 6); p.b.toArray(this.pos, i * 6 + 3); }
      for (let k = 0; k < 2; k++) { this.color.toArray(this.col, (i * 2 + k) * 4); this.col[(i * 2 + k) * 4 + 3] = alpha * (k ? 1 : 0.4); }
    }
    this.mesh.visible = this.points.length > 1;
    this.geometry.attributes.position.needsUpdate = true; this.geometry.attributes.color.needsUpdate = true;
  }
  dispose() { this.scene.remove(this.mesh); this.geometry.dispose(); }
}

/** A floor warning: a pale shape for the whole danger area, and a stronger one that fills as the attack arrives. */
export class Warning {
  constructor(scene) {
    this.group = new THREE.Group(); this.scene = scene; scene.add(this.group);
    this.back = new THREE.Mesh(new THREE.BufferGeometry(), flat(0xffffff, 0.2)); this.fill = new THREE.Mesh(this.back.geometry, flat(0xffffff, 0.4));
    this.back.position.y = 0.035; this.fill.position.y = 0.045;
    this.group.add(this.back, this.fill); this.key = "";
  }
  show(kind, size, x, z, face, progress, mine) {
    const key = `${kind}${size.join()}`;
    if (key !== this.key) {
      this.key = key; this.back.geometry.dispose();
      const g = kind === "arc" ? new THREE.CircleGeometry(size[0], 32, -Math.PI / 2 - size[1] / 2, size[1]) : kind === "lane" ? new THREE.PlaneGeometry(size[1], size[0]).translate(0, -size[0] / 2, 0) : new THREE.CircleGeometry(size[0], 44);
      this.back.geometry = this.fill.geometry = g.rotateX(-Math.PI / 2);
    }
    const color = mine ? COLORS.chalk : 0xffe03d;
    this.back.material.color.set(color); this.fill.material.color.set(color);
    this.back.material.opacity = mine ? 0.14 : 0.32; this.fill.material.opacity = mine ? 0.2 : 0.6;
    this.group.visible = true; this.group.position.set(x, 0, z); this.group.rotation.y = face;
    const p = Math.max(0.02, Math.min(1, progress));
    this.fill.scale.set(kind === "lane" ? 1 : p, 1, p);
  }
  hide() { this.group.visible = false; }
  dispose() { this.scene.remove(this.group); this.back.geometry.dispose(); }
}
