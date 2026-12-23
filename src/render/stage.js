// Renderer, light, camera and screen shake.
import * as THREE from "three";
import { COLORS } from "./toon.js";

export class Stage {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(COLORS.void);
    this.scene.fog = new THREE.Fog(COLORS.void, 27, 46);
    this.camera = new THREE.PerspectiveCamera(36, 1, 1, 90);
    this.focus = new THREE.Vector3();
    this.trauma = 0; this.punch = 0; this.shakeScale = 1; this.kick = new THREE.Vector2();
    this.quality = 1; this.slow = 0;

    this.scene.add(new THREE.HemisphereLight(0xfff0dc, 0xc05a4a, 1.5));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.3);
    sun.position.set(-9, 20, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 14, bottom: -14, near: 2, far: 45 });
    sun.shadow.bias = -0.001; sun.shadow.normalBias = 0.07;
    this.scene.add(sun);
    this.ray = new THREE.Raycaster();
    this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.resize();
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
    if (!w || !h) return;
    this.width = w; this.height = h;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.quality ? 2 : 1));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Narrow windows pull back so the same width of yard stays in view.
    this.distance = 25 * Math.max(1, Math.min(1.9, 1.45 / this.camera.aspect));
    Object.assign(this.scene.fog, { near: this.distance + 3, far: this.distance + 22 });
    this.camera.updateProjectionMatrix();
  }

  /** 0 to 1. Shake falls off with its square, so small hits stay small. */
  shake(amount, dx = 0, dz = 0) {
    this.trauma = Math.min(1, this.trauma + amount);
    this.kick.x += dx * amount * 0.7; this.kick.y += dz * amount * 0.7;
  }
  zoom(amount) { this.punch = Math.max(this.punch, amount); }

  follow(x, z, dt) {
    const k = 1 - Math.exp(-7 * dt);
    this.focus.x += (x - this.focus.x) * k; this.focus.z += (z - this.focus.z) * k;
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    this.punch *= Math.exp(-9 * dt);
    this.kick.multiplyScalar(Math.exp(-13 * dt));
    const t = performance.now() / 1000, s = this.trauma ** 2 * this.shakeScale;
    const wave = (a, b) => Math.sin(t * a) * 0.6 + Math.sin(t * b + 1.7) * 0.4;
    const kx = this.kick.x * this.shakeScale, kz = this.kick.y * this.shakeScale;
    const d = this.distance * (1 - this.punch * this.shakeScale * 0.045);
    this.camera.position.set(this.focus.x + kx + wave(71, 97) * s * 0.55, d * 0.84, this.focus.z + kz + d * 0.55 + wave(83, 61) * s * 0.55);
    this.camera.lookAt(this.focus.x + kx, 0, this.focus.z + kz);
    this.camera.rotateZ(wave(67, 89) * s * 0.025);
    this.camera.updateMatrixWorld();
  }

  /** Where a screen position touches the ground. */
  toGround(px, py) {
    this.ray.setFromCamera(new THREE.Vector2(px / this.width * 2 - 1, 1 - py / this.height * 2), this.camera);
    return this.ray.ray.intersectPlane(this.ground, new THREE.Vector3());
  }
  toScreen(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (v.x + 1) / 2 * this.width, y: (1 - v.y) / 2 * this.height };
  }

  /** Drop resolution and shadows if the frame rate stays low. */
  watchSpeed(dt) {
    this.slow = dt > 1 / 45 && dt < 0.2 ? this.slow + dt : Math.max(0, this.slow - dt * 2);
    if (this.quality && this.slow > 2.5) { this.quality = 0; this.renderer.shadowMap.autoUpdate = true; this.resize(); }
  }
  render() { this.renderer.render(this.scene, this.camera); }
}
