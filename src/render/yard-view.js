// Draws the yard: painted clay floor, pits, breakable stone walls, rubble and the marks fights leave behind.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { toon, outlineMaterial, COLORS } from "./toon.js";
import { laidWall } from "./mortar-rig.js";

const SPAN = { x: 27, z: 17 }, PX = 76; // metres covered by the floor texture, pixels per metre
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const hex = (n) => `#${n.toString(16).padStart(6, "0")}`;

export class YardView {
  /** Pass the last round's view as `before` and its cracks and rubble are still there. */
  constructor(scene, yard, before = null) {
    this.scene = scene; this.yard = yard; this.scars = []; this.laid = new Map(); // walls fighters have built
    this.group = new THREE.Group();
    scene.add(this.group);
    this.#floor(yard);
    for (const mark of before?.scars.slice(-60) ?? []) this.scar(...mark);
    this.#walls(yard, before);
    this.#below();
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => { o.geometry?.dispose(); });
    this.texture.dispose();
  }

  #floor(yard) {
    const shape = new THREE.Shape(yard.outline.map(([x, z]) => new THREE.Vector2(x, -z)));
    for (const p of yard.pits) shape.holes.push(new THREE.Path().absarc(p.x, -p.z, p.r, 0, Math.PI * 2, true));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false, curveSegments: 28 });
    geometry.rotateX(-Math.PI / 2).translate(0, -3, 0);
    const canvas = document.createElement("canvas");
    canvas.width = SPAN.x * PX; canvas.height = SPAN.z * PX;
    this.pen = canvas.getContext("2d");
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.texture.repeat.set(1 / SPAN.x, 1 / SPAN.z); this.texture.offset.set(0.5, 0.5);
    this.#paint(yard);
    const floor = new THREE.Mesh(geometry, [toon(0xe9d6d2, { map: this.texture }), toon(0x7d2119)]);
    floor.receiveShadow = true;
    this.group.add(floor);
    // Lit brick linings that fade to black, so a pit reads as deep at a glance.
    for (const p of yard.pits) {
      const lining = new THREE.CylinderGeometry(p.r, p.r * 0.93, 4.5, 40, 6, true).translate(0, -2.26, 0), y = lining.attributes.position, colors = [];
      const lit = new THREE.Color(0xb4452f), dark = new THREE.Color(COLORS.void);
      for (let i = 0; i < y.count; i++) colors.push(...lit.clone().lerp(dark, Math.min(1, -y.getY(i) / 3)).toArray());
      lining.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      const mesh = new THREE.Mesh(lining, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
      mesh.position.set(p.x, 0, p.z); this.group.add(mesh);
    }
  }

  #paint(yard) {
    const c = this.pen;
    c.setTransform(PX, 0, 0, PX, SPAN.x / 2 * PX, SPAN.z / 2 * PX); // draw in metres from here on
    c.fillStyle = hex(COLORS.clay); c.fillRect(-14, -9, 28, 18);
    for (let i = 0; i < 90; i++) {
      c.fillStyle = i % 3 ? "rgba(185,51,34,.16)" : "rgba(255,150,100,.13)";
      c.beginPath(); c.ellipse(rnd(-14, 14), rnd(-9, 9), rnd(0.4, 2.4), rnd(0.2, 0.9), rnd(-0.4, 0.4), 0, 7); c.fill();
    }
    for (let i = 0; i < 500; i++) { c.fillStyle = i % 2 ? "rgba(120,28,20,.35)" : "rgba(255,190,150,.35)"; c.fillRect(rnd(-14, 14), rnd(-9, 9), rnd(0.03, 0.08), rnd(0.03, 0.06)); }
    // Chalk: a centre ring, a broken halfway line, and old scores.
    const chalk = (alpha, width) => { c.strokeStyle = `rgba(255,244,228,${alpha})`; c.lineWidth = width; c.lineCap = "round"; };
    for (let k = 0; k < 3; k++) { chalk(0.4, 0.09); c.beginPath(); c.arc(rnd(-0.04, 0.04), rnd(-0.04, 0.04), 2.7, rnd(6), rnd(6) + 4); c.stroke(); }
    chalk(0.55, 0.12);
    for (let z = -7.4; z < 7.4; z += 0.9) if (Math.abs(z) > 2.9) { c.beginPath(); c.moveTo(rnd(-0.03, 0.03), z); c.lineTo(rnd(-0.03, 0.03), z + 0.55); c.stroke(); }
    if (!yard.pits.some((p) => Math.hypot(p.x, p.z) < 1)) this.#bell(c);
    for (const [x, z, n] of [[-10.6, -4.6, 5], [9.4, 5.1, 4], [-4.6, 6.4, 5], [4.2, -6.5, 3]]) {
      chalk(0.6, 0.075);
      for (let i = 0; i < Math.min(n, 4); i++) { c.beginPath(); c.moveTo(x + i * 0.22, z); c.lineTo(x + i * 0.22 + 0.05, z + 0.62); c.stroke(); }
      if (n > 4) { c.beginPath(); c.moveTo(x - 0.14, z + 0.5); c.lineTo(x + 0.84, z + 0.12); c.stroke(); }
    }
    for (const p of yard.pits) {
      c.strokeStyle = "rgba(90,20,18,.85)"; c.lineWidth = 0.75; c.beginPath(); c.arc(p.x, p.z, p.r + 0.12, 0, 7); c.stroke();
      chalk(0.95, 0.17); c.lineCap = "butt"; c.setLineDash([0.52, 0.36]); c.beginPath(); c.arc(p.x, p.z, p.r + 0.32, 0, 7); c.stroke(); c.setLineDash([]);
    }
    this.texture.needsUpdate = true;
  }

  #bell(c) {
    c.fillStyle = "rgba(255,244,228,.3)";
    c.beginPath(); c.moveTo(-0.3, -1.1);
    c.bezierCurveTo(-1.1, -0.9, -0.8, 0.3, -1.45, 0.85); c.lineTo(1.45, 0.85); c.bezierCurveTo(0.8, 0.3, 1.1, -0.9, 0.3, -1.1); c.fill();
    c.beginPath(); c.arc(0, 1.12, 0.3, 0, 7); c.fill();
    c.strokeStyle = hex(COLORS.clay); c.lineWidth = 0.09; c.beginPath(); c.moveTo(0.35, 0.85); c.lineTo(0.15, 0.3); c.lineTo(0.42, 0); c.lineTo(0.2, -0.45); c.stroke();
  }

  /** Permanent cracks. They stay for the whole match, like everything else that happens here. */
  scar(x, z, size, dx = 0, dz = 0, seed = Math.floor(Math.random() * 1e9)) {
    this.scars.push([x, z, size, dx, dz, seed]);
    // Seeded, so the same crack can be drawn again when the next round begins.
    let n = seed % 2147483646 + 1;
    const random = () => (n = n * 48271 % 2147483647) / 2147483647, rnd = (a, b) => a + random() * (b - a);
    const c = this.pen, spokes = Math.round(5 + size * 3), lean = Math.atan2(dz, dx), aimed = dx || dz;
    c.lineCap = "round"; c.lineJoin = "round";
    c.fillStyle = "rgba(110,26,20,.28)"; c.beginPath(); c.ellipse(x, z, size * 0.6, size * 0.45, lean, 0, 7); c.fill();
    const line = (x0, z0, x1, z1, width) => { c.strokeStyle = "rgba(58,14,16,.88)"; c.lineWidth = width; c.beginPath(); c.moveTo(x0, z0); c.lineTo(x1, z1); c.stroke(); };
    const wide = 0.1 * Math.sqrt(size), joints = [];
    for (let i = 0; i < spokes; i++) {
      const heading = aimed ? lean + (i / (spokes - 1) - 0.5) * 2.6 + rnd(-0.15, 0.15) : i / spokes * Math.PI * 2 + rnd(-0.2, 0.2);
      const reach = size * rnd(0.55, 1.1), parts = 5;
      let px = x, pz = z;
      for (let k = 0; k < parts; k++) {
        // Jagged but always heading outwards. Letting the angle wander makes it look like a spider.
        const a = heading + (k % 2 ? 1 : -1) * rnd(0.15, 0.5), r = reach / parts;
        const nx = px + Math.cos(a) * r, nz = pz + Math.sin(a) * r;
        line(px, pz, nx, nz, wide * (1 - k / parts) + 0.018);
        if (k > 0 && k < parts - 1 && random() < 0.6) { const b = a + (random() < 0.5 ? -1 : 1) * rnd(0.6, 1.1); line(nx, nz, nx + Math.cos(b) * r * 0.9, nz + Math.sin(b) * r * 0.9, wide * 0.35 + 0.015); }
        px = nx; pz = nz;
        if (k === 1) joints.push([nx, nz]);
      }
    }
    // Join some spokes near the middle, so the clay looks broken into plates.
    joints.forEach(([ax, az], i) => { const next = joints[i + 1] ?? (aimed ? null : joints[0]); if (next && random() < 0.7) line(ax, az, next[0], next[1], wide * 0.45); });
    this.texture.needsUpdate = true;
  }

  #walls(yard, before) {
    this.blocks = [];
    for (const wall of yard.walls) {
      const len = Math.hypot(wall.bx - wall.ax, wall.bz - wall.az), ux = (wall.bx - wall.ax) / len, uz = (wall.bz - wall.az) / len;
      // Walls nearest the camera are lower, so they never hide a fighter.
      const rows = wall.outer && wall.az > 7 && wall.bz > 7 ? 1 : wall.outer && Math.max(wall.az, wall.bz) > 4.5 ? 2 : wall.outer ? 3 : 2;
      for (let row = 0; row < rows; row++) {
        const n = Math.max(2, Math.round(len / 0.95)), size = len / n, shift = row % 2 ? size / 2 : 0;
        for (let i = 0; i < n + (row % 2 ? 1 : 0); i++) {
          let from = i * size - shift, to = from + size;
          from = Math.max(0, from); to = Math.min(len, to);
          const mid = (from + to) / 2;
          this.blocks.push({
            wall: wall.id, row, x: wall.ax + ux * mid, y: 0.29 + row * 0.55, z: wall.az + uz * mid, yaw: Math.atan2(-uz, ux) + rnd(-0.03, 0.03),
            w: to - from - 0.05, h: 0.53, d: rnd(0.62, 0.74), tint: rnd(0.86, 1.05), order: Math.random() + (rows - row) * 0.35, gone: false, tx: 0, tz: 0,
          });
        }
      }
    }
    const geometry = new RoundedBoxGeometry(1, 1, 1, 2, 0.1);
    const total = this.blocks.length + 170;
    this.stones = new THREE.InstancedMesh(geometry, toon(0xffffff), total);
    this.edges = new THREE.InstancedMesh(geometry, outlineMaterial(0.04), total);
    this.edges.instanceMatrix = this.stones.instanceMatrix;
    this.stones.castShadow = true; // but they don't receive any: it only made ragged edges
    this.stones.frustumCulled = this.edges.frustumCulled = false;
    this.group.add(this.stones, this.edges);
    this.rubble = []; this.nextRubble = 0;
    this.hp = yard.walls.map((w) => w.hp);
    for (let i = 0; i < total; i++) this.stones.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
    for (const wall of yard.walls) for (let hits = wall.max - wall.hp; hits > 0; hits--) this.#wear(wall.id, wall.hp === 0, 0, 0);
    this.#place();
    this.rubble = (before?.rubble ?? []).filter((r) => r.s && this.#onFloor(r.x, r.z)).map((r) => ({ ...r, still: false, vx: 0, vy: 0, vz: 0, sx: 0, sz: 0 }));
    this.nextRubble = this.rubble.length % 170;
  }

  /** Loosen a wall, or take it down. Returns the blocks that came off. */
  #wear(id, broke, dx, dz) {
    const mine = this.blocks.filter((b) => b.wall === id && !b.gone).sort((a, b) => a.order - b.order), drop = broke ? mine.length : Math.ceil(mine.length * 0.22);
    mine.forEach((b, i) => {
      if (i < drop) b.gone = true;
      else { b.tx = rnd(-0.16, 0.16); b.tz = rnd(-0.12, 0.12); b.yaw += rnd(-0.12, 0.12); b.x += dx * rnd(0.12); b.z += dz * rnd(0.12); }
    });
    return mine.slice(0, drop);
  }

  #place() {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), color = new THREE.Color();
    this.blocks.forEach((b, i) => {
      const hurt = 1 - this.hp[b.wall] / this.yard.walls[b.wall].max;
      q.setFromEuler(e.set(b.tx, b.yaw, b.tz));
      const s = b.gone ? 0 : 1;
      this.stones.setMatrixAt(i, m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.w * s, b.h * s, b.d * s)));
      this.stones.setColorAt(i, color.set(COLORS.stone).lerp(new THREE.Color(COLORS.stoneDark), hurt * 0.75).multiplyScalar(b.tint));
    });
    this.stones.instanceMatrix.needsUpdate = true;
    this.stones.instanceColor.needsUpdate = true;
  }

  /** A wall took a hit: knock blocks loose, or bring it all down. */
  hitWall(id, broke, dx, dz) {
    if (typeof id === "string") { const o = this.laid.get(id); if (o) o.shake = 1; return; }
    this.hp[id] = this.yard.walls[id].hp;
    for (const b of this.#wear(id, broke, dx, dz)) this.#throwBlock(b, dx, dz, broke ? 1 : 0.45);
    this.#place();
  }

  #throwBlock(b, dx, dz, force) {
    const pieces = force > 0.8 ? 2 : 1;
    for (let k = 0; k < pieces; k++) {
      this.rubble[this.nextRubble] = {
        x: b.x + rnd(-0.2, 0.2), y: b.y, z: b.z + rnd(-0.2, 0.2),
        vx: dx * rnd(3, 11) * force + rnd(-2.5, 2.5), vy: rnd(3, 8) * (0.5 + force * 0.5), vz: dz * rnd(3, 11) * force + rnd(-2.5, 2.5),
        rx: 0, ry: b.yaw, rz: 0, sx: rnd(-9, 9), sz: rnd(-9, 9), s: rnd(0.24, 0.5), tint: b.tint, still: false,
      };
      this.nextRubble = (this.nextRubble + 1) % 170;
    }
  }

  #onFloor(x, z) {
    if (this.yard.pits.some((p) => Math.hypot(x - p.x, z - p.z) < p.r)) return false;
    return this.yard.outline.every(([ax, az], i, all) => { const [bx, bz] = all[(i + 1) % all.length]; return (x - ax) * -(bz - az) + (z - az) * (bx - ax) > 0; });
  }

  /** The ends of any wall, including one that has just gone. */
  wall(id) { return this.yard.walls.find((w) => w.id === id) ?? this.laid.get(id)?.wall ?? null; }

  #laid(dt) {
    for (const wall of this.yard.walls) if (wall.built && !this.laid.has(wall.id)) {
      const mesh = laidWall(Math.hypot(wall.bx - wall.ax, wall.bz - wall.az));
      mesh.position.set((wall.ax + wall.bx) / 2, 0, (wall.az + wall.bz) / 2); mesh.rotation.y = Math.atan2(-(wall.bz - wall.az), wall.bx - wall.ax);
      this.group.add(mesh); this.laid.set(wall.id, { wall: { ...wall }, mesh, age: 0, shake: 0 });
    }
    for (const [id, o] of this.laid) {
      const live = this.yard.walls.find((w) => w.id === id);
      o.age += dt; o.shake = Math.max(0, o.shake - dt * 4);
      if (!live) { this.group.remove(o.mesh); o.mesh.traverse((m) => m.geometry?.dispose()); this.laid.delete(id); continue; }
      const worn = live.hp < live.max || live.left < 1.5; // about to go: it trembles
      for (const m of o.mesh.children) {
        const k = Math.min(1, Math.max(0, (o.age - m.userData.wait) / 0.13)), over = 1 + Math.sin(k * Math.PI) * 0.25;
        m.position.y = m.userData.y - (1 - k) * 1.5; m.scale.y = over;
        m.rotation.z = (worn ? Math.sin(o.age * 41 + m.position.x * 9) * 0.035 : 0) + o.shake * Math.sin(o.age * 60 + m.position.x * 5) * 0.16;
      }
    }
  }

  update(dt) {
    this.#laid(dt);
    let moved = false;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), color = new THREE.Color();
    this.rubble.forEach((r, i) => {
      if (r.still) return;
      moved = true;
      r.vy -= 24 * dt; r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt; r.rx += r.sx * dt; r.rz += r.sz * dt;
      const rest = r.s * 0.4;
      if (r.y < rest && r.y > -0.6 && this.#onFloor(r.x, r.z)) {
        r.y = rest;
        if (Math.abs(r.vy) > 2) { r.vy *= -0.35; r.vx *= 0.6; r.vz *= 0.6; r.sx *= 0.5; r.sz *= 0.5; } else r.still = true;
      }
      if (r.y < -14) { r.still = true; r.s = 0; }
      const at = this.blocks.length + i;
      this.stones.setMatrixAt(at, m.compose(new THREE.Vector3(r.x, r.y, r.z), q.setFromEuler(e.set(r.rx, r.ry, r.rz)), new THREE.Vector3(r.s * 1.2, r.s, r.s)));
      this.stones.setColorAt(at, color.set(COLORS.stone).multiplyScalar(r.tint * 0.92));
    });
    if (moved) { this.stones.instanceMatrix.needsUpdate = true; this.stones.instanceColor.needsUpdate = true; }
  }

  /** Broken pillars far below, so the drop reads as a long way down. */
  #below() {
    const material = toon(0x8a2f35), geometry = new THREE.CylinderGeometry(0.9, 1.15, 1, 7);
    const spots = [];
    for (let i = 0; i < 46; i++) {
      const a = i / 46 * Math.PI * 2, r = rnd(1.15, 1.9), top = rnd(-13, -5);
      spots.push([Math.cos(a) * 15 * r, top, Math.sin(a) * 11 * r, rnd(0.8, 1.9)]);
    }
    const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
    spots.forEach(([x, top, z, s], i) => mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, top - 10, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(-0.06, 0.06), rnd(6), rnd(-0.06, 0.06))), new THREE.Vector3(s, 20, s))));
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }
}
