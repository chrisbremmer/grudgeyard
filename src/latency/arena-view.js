// A small moving arena, so you can see how smooth other players look as well as read the numbers.
export const WORLD = { width: 1000, height: 700, radius: 34 };
const SPEED = 340;
const INTERPOLATION_MS = 100;
const COLORS = ["#fff4e4", "#ffd34d", "#5ad1ff", "#b6f36b", "#ff9ad5", "#1d1113"];
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/** Everyone sorts the same peer list, so everyone sees the same colors. */
export const colorOf = (peer, peers) => COLORS[Math.max(0, peers.indexOf(peer)) % COLORS.length];

function cracks(seed, count) {
  let state = seed;
  const random = () => ((state = (state * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: count }, () => {
    let x = random() * WORLD.width, y = random() < 0.5 ? 0 : WORLD.height, angle = (y ? -1 : 1) * (0.5 + random() * 2.1);
    const line = [[x, y]];
    for (let i = 0; i < 4 + random() * 6; i += 1) {
      angle += (random() - 0.5) * 1.3;
      x += Math.cos(angle) * 34; y += Math.sin(angle) * 34;
      line.push([x, y]);
    }
    return { line, width: 3 + random() * 6 };
  });
}

export class ArenaView {
  #canvas; #context; #keys = new Set(); #target = null; #remotes = new Map(); #cracks = cracks(1701, 16); #last = null;
  me = { x: 200 + Math.random() * 600, y: 200 + Math.random() * 300 };

  constructor(canvas) {
    this.#canvas = canvas;
    this.#context = canvas.getContext("2d");
    const moves = { KeyW: "up", ArrowUp: "up", KeyS: "down", ArrowDown: "down", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right" };
    addEventListener("keydown", (event) => {
      if (!moves[event.code] || event.ctrlKey || event.metaKey || event.altKey) return;
      this.#keys.add(moves[event.code]);
      this.#target = null;
      event.preventDefault();
    });
    addEventListener("keyup", (event) => this.#keys.delete(moves[event.code]));
    addEventListener("blur", () => this.#keys.clear());
    const aim = (event) => {
      const box = canvas.getBoundingClientRect(), view = this.#view();
      this.#target = { x: ((event.clientX - box.left) * view.ratio - view.left) / view.scale, y: ((event.clientY - box.top) * view.ratio - view.top) / view.scale };
    };
    canvas.addEventListener("pointerdown", (event) => { canvas.setPointerCapture(event.pointerId); aim(event); });
    canvas.addEventListener("pointermove", (event) => { if (canvas.hasPointerCapture(event.pointerId)) aim(event); });
    canvas.addEventListener("pointerup", () => { this.#target = null; });
    canvas.addEventListener("pointercancel", () => { this.#target = null; });
  }

  /** Positions come from other people's pages, so check them before drawing. */
  remote(peer, position, now) {
    if (!Array.isArray(position) || !position.slice(0, 2).every(Number.isFinite) || position.length < 2) return;
    const point = { x: clamp(position[0], 0, WORLD.width), y: clamp(position[1], 0, WORLD.height), at: now };
    const track = this.#remotes.get(peer) ?? [];
    track.push(point);
    while (track.length > 20) track.shift();
    this.#remotes.set(peer, track);
  }

  forget(peer) { this.#remotes.delete(peer); }

  frame(now, myPeer, peers) {
    const dt = Math.min(0.05, (now - (this.#last ?? now)) / 1000);
    this.#last = now;
    this.#move(dt);
    this.#draw(now, myPeer, peers);
  }

  #move(dt) {
    let x = this.#keys.has("right") - this.#keys.has("left"), y = this.#keys.has("down") - this.#keys.has("up"), limit = Infinity;
    if (this.#target) { x = this.#target.x - this.me.x; y = this.#target.y - this.me.y; limit = Math.hypot(x, y); }
    const length = Math.hypot(x, y);
    if (!length) return;
    const step = Math.min(SPEED * dt, limit);
    this.me.x = clamp(this.me.x + (x / length) * step, WORLD.radius, WORLD.width - WORLD.radius);
    this.me.y = clamp(this.me.y + (y / length) * step, WORLD.radius, WORLD.height - WORLD.radius);
  }

  #view() {
    const { width, height } = this.#canvas;
    const ratio = width / (this.#canvas.clientWidth || 1);
    const pad = 24 * ratio, top = 96 * ratio, bottom = 52 * ratio;
    const scale = Math.max(0.05, Math.min((width - pad * 2) / WORLD.width, (height - top - bottom) / WORLD.height));
    return { ratio, scale, left: (width - WORLD.width * scale) / 2, top: top + (height - top - bottom - WORLD.height * scale) / 2 };
  }

  #draw(now, myPeer, peers) {
    const canvas = this.#canvas, c = this.#context, ratio = Math.min(2, devicePixelRatio || 1);
    const width = Math.round(canvas.clientWidth * ratio), height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const view = this.#view();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = "#e4472f";
    c.fillRect(0, 0, width, height);
    c.setTransform(view.scale, 0, 0, view.scale, view.left, view.top);
    c.lineJoin = c.lineCap = "round";
    c.fillStyle = "#ef6547";
    c.fillRect(0, 0, WORLD.width, WORLD.height);
    c.save();
    c.beginPath(); c.rect(0, 0, WORLD.width, WORLD.height); c.clip();
    c.strokeStyle = "#f58a68"; c.lineWidth = 10;
    c.beginPath(); c.arc(500, 350, 120, 0, 7); c.stroke();
    c.strokeStyle = "#a82a1b";
    for (const { line, width: size } of this.#cracks) {
      line.slice(1).forEach((point, i) => { c.lineWidth = size * (1 - i / line.length); c.beginPath(); c.moveTo(...line[i]); c.lineTo(...point); c.stroke(); });
    }
    c.restore();
    c.strokeStyle = "#1d1113"; c.lineWidth = 14;
    c.strokeRect(-7, -7, WORLD.width + 14, WORLD.height + 14);
    for (const [peer, track] of this.#remotes) this.#fighter(this.#interpolate(track, now - INTERPOLATION_MS), colorOf(peer, peers));
    this.#fighter(this.me, colorOf(myPeer, peers), true);
  }

  #interpolate(track, at) {
    for (let i = track.length - 1; i > 0; i -= 1) {
      const a = track[i - 1], b = track[i];
      if (a.at <= at && at <= b.at) {
        const t = (at - a.at) / (b.at - a.at || 1);
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
    }
    return at < track[0].at ? track[0] : track[track.length - 1];
  }

  #fighter({ x, y }, color, mine = false) {
    const c = this.#context, r = WORLD.radius;
    c.fillStyle = "rgb(29 17 19 / .3)";
    c.beginPath(); c.ellipse(x, y + r * 0.75, r, r * 0.45, 0, 0, 7); c.fill();
    c.fillStyle = color; c.strokeStyle = "#1d1113"; c.lineWidth = 7;
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.stroke();
    c.fillStyle = color === "#1d1113" ? "#fff4e4" : "#1d1113";
    c.beginPath(); c.roundRect(x - 21, y - 12, 42, 13, 5); c.fill();
    if (!mine) return;
    c.font = "700 26px Rubik, sans-serif"; c.textAlign = "center"; c.fillStyle = "#1d1113";
    c.fillText("You", x, y - r - 14);
  }
}
