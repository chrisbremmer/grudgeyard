// Best of five, as a small serialisable state machine. One computer runs it and the others copy it.
// The two sides are numbered 0 and 1. A side is one fighter, or two in 2v2.
import { CHANGES } from "../sim/changes.js";

export const TIMES = {
  ready: 3, over: 2.6, pick: 9,
  settle: 0.4,          // after a knockout, wait this long in case it was mutual
  close: 40, hurry: 15, // when the yard starts to shrink, and how much sooner "Close in sooner" makes it
  shrink: 24, vanish: 12,
  bellFirst: 9, bellAgain: 15, bellHold: 1.1,
};
export const WINS = 3;
export const BELL = { radius: 1.7, energy: 40, health: 14 };

export function createMatch({ id, seed = 1, changesOn = true }) {
  return { id, changesOn, rng: seed >>> 0, round: 1, phase: "ready", t: 0, score: [0, 0], changes: [], walls: null, options: [], chooser: null, winner: null, settling: 0, bell: newBell() };
}
const newBell = () => ({ up: false, wait: TIMES.bellFirst, owner: null, hold: 0, rung: 0, by: null });

function roll(m) {
  m.rng = (Math.imul(m.rng, 1664525) + 1013904223) >>> 0;
  return m.rng / 4294967296;
}

/**
 * Advance the match. `seen` has, for each side: dead (everyone is down) and inRing (someone is), and pick (an option number, or null).
 * `carry(change)` returns the wall health to start the next round with.
 */
export function stepMatch(m, dt, seen, carry) {
  m.t += dt;
  if (m.phase === "ready") { if (m.t >= TIMES.ready) go(m, "fight"); return; }
  if (m.phase === "fight") {
    stepBell(m, dt, seen);
    if (!seen.dead[0] && !seen.dead[1]) return;
    m.settling += dt;
    if (m.settling < TIMES.settle) return;
    m.winner = seen.dead[0] && seen.dead[1] ? null : seen.dead[0] ? 1 : 0;
    if (m.winner !== null) m.score[m.winner] += 1;
    go(m, "over");
    return;
  }
  if (m.phase === "over") {
    if (m.t < TIMES.over) return;
    if (Math.max(...m.score) >= WINS) { go(m, "end"); return; }
    if (!m.changesOn) { nextRound(m, null, carry); return; }
    m.chooser = m.winner === null ? (roll(m) < 0.5 ? 0 : 1) : 1 - m.winner;
    m.options = threeOptions(m);
    go(m, "pick");
    return;
  }
  if (m.phase === "pick") {
    let pick = Number.isInteger(seen.pick) && seen.pick >= 0 && seen.pick < m.options.length ? seen.pick : null;
    if (pick === null && m.t >= TIMES.pick) pick = Math.floor(roll(m) * m.options.length);
    if (pick !== null) nextRound(m, m.options[pick], carry);
  }
}

function go(m, phase) { m.phase = phase; m.t = 0; m.settling = 0; }

function nextRound(m, change, carry) {
  m.walls = carry(change);
  if (change) m.changes.push(change);
  m.round += 1; m.options = []; m.chooser = null; m.bell = newBell();
  go(m, "ready");
}

function threeOptions(m) {
  // Patching only makes sense once something is broken; each change happens once per match.
  const left = Object.keys(CHANGES).filter((id) => !m.changes.includes(id) && (id !== "patch" || m.round > 1));
  const out = [];
  while (out.length < 3) out.push(left.splice(Math.floor(roll(m) * left.length), 1)[0]);
  return out;
}

function stepBell(m, dt, { inRing }) {
  const b = m.bell;
  if (!b.up) { if ((b.wait -= dt) <= 0) Object.assign(b, { up: true, owner: null, hold: 0 }); return; }
  const alone = inRing[0] !== inRing[1] ? (inRing[0] ? 0 : 1) : null;
  if (alone === null) { b.hold = Math.max(0, b.hold - dt); return; }
  if (b.owner !== alone) { b.hold -= dt * 2; if (b.hold <= 0) { b.owner = alone; b.hold = 0; } return; }
  b.hold += dt;
  if (b.hold >= TIMES.bellHold) Object.assign(b, { up: false, wait: TIMES.bellAgain, rung: b.rung + 1, by: alone, owner: null, hold: 0 });
}

/** How close you must stand to ring the bell. If a pit has opened under it, the rim counts. */
export const bellReach = ({ bell, pits }) => Math.max(BELL.radius, ...pits.filter((p) => Math.hypot(p.x - bell.x, p.z - bell.z) < p.r + 0.5).map((p) => p.r + 1.3));

/** The closing line at this point in the round, or null while the whole yard is open. */
export function zoneAt(m, bell) {
  if (m.phase !== "fight") return null;
  const t = m.t - TIMES.close + (m.changes.includes("hurry") ? TIMES.hurry : 0);
  if (t < 0) return null;
  const k = t < TIMES.shrink ? 1 - 0.78 * (t / TIMES.shrink) : 0.22 * Math.max(0, 1 - (t - TIMES.shrink) / TIMES.vanish);
  return { x: bell.x * (1 - k), z: bell.z * (1 - k), rx: Math.max(0.01, 15 * k), rz: Math.max(0.01, 10.5 * k), damage: 7 + t * 0.35 };
}
