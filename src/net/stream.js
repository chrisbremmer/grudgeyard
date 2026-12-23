// Sends the fighters this computer runs to everyone else, and plays theirs back smoothly here.
// Usually that's one fighter each. The host also sends any the computer is playing.
//
// Every message is complete by itself: recent positions, plus every event the other side hasn't confirmed.
// Messages can be lost, delayed or skipped and nothing goes missing. Theirs is played back slightly in the
// past, so their wind-ups are shown in full and a late message doesn't make them jump. Times are milliseconds.
import { quantile } from "./stats.js";

const KEEP_SAMPLES = 4, SAMPLE_EVERY = 30, MAX_EVENTS = 24, MAX_BYTES = 3300;
const COAST = 25;          // how much of the wait we cover by carrying on in the same direction
const MAX_COAST = 110;
const FLAGS = { launched: 1, stun: 2, fall: 4, dead: 8, shield: 16, air: 32 };
const round = (v, by = 100) => Math.round(v * by) / by;
const finite = (v) => typeof v === "number" && Number.isFinite(v);

export function packFighter(clock, roundNo, f) {
  let flags = 0;
  if (f.launched) flags |= FLAGS.launched; if (f.stun > 0) flags |= FLAGS.stun; if (f.fall) flags |= FLAGS.fall;
  if (f.dead) flags |= FLAGS.dead; if (f.shield > 0) flags |= FLAGS.shield; if (f.air) flags |= FLAGS.air;
  return [Math.round(clock), roundNo, round(f.x), round(f.z), round(f.face), round(f.vx + f.kx, 10), round(f.vz + f.kz, 10), flags, round(f.y)];
}

export class Outbox {
  #seq = 0; #events = []; #samples = new Map(); #seen;
  /** seats: the other computers, which must each confirm every event. */
  constructor(seats) { this.#seen = new Map(seats.map((seat) => [seat, 0])); }
  event(clock, roundNo, who, data) {
    if (!this.#seen.size) return;
    const tidy = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, finite(v) ? round(v, 1000) : v]));
    this.#events.push([++this.#seq, Math.round(clock), roundNo, who, tidy]);
  }
  sample(clock, roundNo, who, f) {
    let list = this.#samples.get(who); if (!list) this.#samples.set(who, list = []);
    const last = list.at(-1);
    if (last && clock - last[0] < SAMPLE_EVERY && last[1] === roundNo) return;
    list.push(packFighter(clock, roundNo, f));
    if (list.length > KEEP_SAMPLES) list.shift();
  }
  confirmed(seat, seq) {
    if (!finite(seq) || !(seq > this.#seen.get(seat))) return;
    this.#seen.set(seat, seq); this.#trim();
  }
  /** Stop waiting for someone who left. */
  drop(seat) { this.#seen.delete(seat); this.#trim(); }
  #trim() { const least = Math.min(...this.#seen.values()); this.#events = this.#events.filter((e) => e[0] > least); }
  get waiting() { return this.#events.length; }
  /** Oldest events first: the other side applies them strictly in order. */
  contents() {
    const s = Object.fromEntries(this.#samples), e = this.#events.slice(0, MAX_EVENTS), room = MAX_BYTES - 700 - JSON.stringify(s).length;
    while (e.length > 1 && JSON.stringify(e).length > room) e.pop();
    return { s, e };
  }
}

export class Inbox {
  #samples = new Map(); #events = []; #ages = []; #newest = -Infinity;
  lastSeq = 0; delay = null;
  get queued() { return this.#events.length; }

  /** `clock` is ours; sample times are theirs. Their difference is folded into the delay. `runs(who)` says which fighters they may speak for. */
  receive({ s, e }, clock, runs) {
    if (s && typeof s === "object" && !Array.isArray(s)) {
      const before = this.#newest;
      for (const [key, list] of Object.entries(s)) {
        const who = Number(key); if (!Array.isArray(list) || !runs(who)) continue;
        let mine = this.#samples.get(who); if (!mine) this.#samples.set(who, mine = []);
        for (const x of list) {
          if (!Array.isArray(x) || x.length < 9 || !x.every(finite) || x[0] <= (mine.at(-1)?.[0] ?? -Infinity)) continue;
          if (Math.abs(x[2]) > 60 || Math.abs(x[3]) > 60) continue;
          mine.push(x); this.#newest = Math.max(this.#newest, x[0]);
        }
        if (mine.length > 90) mine.splice(0, mine.length - 90);
      }
      if (this.#newest > before) {
        // How stale our newest sample was just before this arrived: that is the wait playback has to cover.
        this.#ages.push(clock - (before === -Infinity ? this.#newest - 60 : before));
        if (this.#ages.length > 60) this.#ages.shift();
      }
    }
    if (Array.isArray(e)) for (const x of e) {
      if (!Array.isArray(x) || !finite(x[0]) || !finite(x[1]) || !finite(x[2]) || typeof x[4]?.type !== "string") continue;
      if (x[0] !== this.lastSeq + 1) continue;
      this.lastSeq = x[0]; if (runs(x[3])) this.#events.push(x);
    }
  }

  /** Move playback on. Returns the events now due, or null before anything arrived. */
  advance(clock, dt, roundNo) {
    if (!this.#ages.length) return null;
    const want = quantile(this.#ages, 0.9) - COAST;
    if (this.delay === null || Math.abs(want - this.delay) > 300) this.delay = want;
    else this.delay += Math.max(-0.06 * dt, Math.min(0.1 * dt, want - this.delay)); // ease, so it never visibly jumps
    const at = clock - this.delay, due = [];
    while (this.#events.length) {
      const [, time, r, who, data] = this.#events[0];
      if (r > roundNo) break;                 // their next round has begun, ours hasn't
      if (r === roundNo && time > at) break;
      this.#events.shift();
      if (r === roundNo) due.push({ who, data });
    }
    return { due, state: (who) => this.#stateAt(who, at, roundNo) };
  }

  #stateAt(who, at, roundNo) {
    const mine = (this.#samples.get(who) ?? []).filter((s) => s[1] === roundNo);
    if (!mine.length) return null;
    let i = mine.length - 1;
    while (i > 0 && mine[i][0] > at) i--;
    const a = mine[i], b = mine[i + 1], out = { flags: a[7], vx: a[5], vz: a[6], y: a[8] };
    if (b && at >= a[0]) {
      const k = (at - a[0]) / (b[0] - a[0]), turn = Math.atan2(Math.sin(b[4] - a[4]), Math.cos(b[4] - a[4]));
      return { ...out, x: a[2] + (b[2] - a[2]) * k, z: a[3] + (b[3] - a[3]) * k, y: a[8] + (b[8] - a[8]) * k, face: a[4] + turn * k };
    }
    const on = Math.max(0, Math.min(MAX_COAST, at - a[0])) / 1000;
    return { ...out, x: a[2] + a[5] * on, z: a[3] + a[6] * on, face: a[4] };
  }
  static has = (flags, name) => (flags & FLAGS[name]) !== 0;
}
