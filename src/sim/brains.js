// Computer-controlled fighters. Each returns the same input a player would send.
import { random, ready } from "./world.js";
import { enemies, bracing } from "./combat.js";
import { abilityOf } from "./champions.js";

const still = (f) => ({ mx: 0, mz: 0, ax: f.x + Math.sin(f.face), az: f.z + Math.cos(f.face), press: [], hold: false, cancel: false });
const nearest = (w, f) => enemies(w, f).sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z))[0];

/** The practice dummy. mode: "stand", "stroll" or "throw". */
export function dummyBrain(w, f, mode) {
  const input = still(f), foe = nearest(w, f), b = f.brain;
  if (foe) { input.ax = foe.x; input.az = foe.z; }
  if (mode === "stand") return input;
  if (!(b.until > w.time)) {
    b.until = w.time + 1.2 + random(w) * 1.6;
    const angle = random(w) * Math.PI * 2;
    // Drift back towards the middle so it never sulks in a corner.
    b.mx = Math.cos(angle) - f.x / 13; b.mz = Math.sin(angle) - f.z / 8;
    b.rest = random(w) < 0.3;
  }
  if (!b.rest) { input.mx = b.mx; input.mz = b.mz; }
  if (mode === "throw" && foe && !foe.fall && !f.act && ready(f, "brick")) input.press.push("primary");
  return input;
}

/** Plays Knell with human-ish reaction times. skill runs from 0 to 1. */
export function knellBrain(w, f, skill = 0.5) {
  const input = still(f), foe = nearest(w, f), b = f.brain;
  if (!foe) return input;
  const dx = foe.x - f.x, dz = foe.z - f.z, d = Math.hypot(dx, dz) || 1;
  if (!(b.until > w.time)) {
    b.until = w.time + 0.3 + random(w) * 0.5;
    b.side = random(w) < 0.5 ? -1 : 1;
    b.off = (random(w) - 0.5) * (1.1 - skill) * 1.2;
    b.bold = random(w);
  }
  input.ax = foe.x + (-dz / d) * b.off * d * 0.3; input.az = foe.z + (dx / d) * b.off * d * 0.3;
  const near = d < 2.4 ? -0.3 : 1;
  input.mx = dx / d * near - dz / d * b.side * 0.7; input.mz = dz / d * near + dx / d * b.side * 0.7;
  if (foe.fall || foe.shield > 0.2) { input.mx = -dx / d; input.mz = -dz / d; return input; }
  if (f.act) return input;

  const threat = abilityOf(foe);
  const seen = threat && foe.act.phase === "windup" && foe.act.t > 0.26 - skill * 0.12;
  if (seen && d < 4 && ready(f, "brace") && b.bold < 0.25 + skill * 0.5) input.press.push("guard");
  else if (bracing(foe)) { input.mx = -dx / d; input.mz = -dz / d; } // don't feed a counter
  else if (d < 7 && ready(f, "lastCall")) input.press.push("ultimate");
  else if (d < 4 && ready(f, "smashOut") && b.bold > 0.6) input.press.push("power");
  else if (d < 3.8 && ready(f, "ringOut") && b.bold > 0.3) input.press.push("secondary");
  else if (d > 4.5 && d < 8 && ready(f, "heave") && b.bold > 0.7) input.press.push("dash");
  else if (d < 3) input.press.push("primary");
  return input;
}

/** Plays Wick: keep a gap, throw embers, yank people into things. */
export function wickBrain(w, f, skill = 0.5) {
  const input = still(f), foe = nearest(w, f), b = f.brain;
  if (!foe) return input;
  const dx = foe.x - f.x, dz = foe.z - f.z, d = Math.hypot(dx, dz) || 1;
  if (!(b.until > w.time)) {
    b.until = w.time + 0.3 + random(w) * 0.5;
    b.side = random(w) < 0.5 ? -1 : 1;
    b.off = (random(w) - 0.5) * (1.1 - skill) * 1.6;
    b.bold = random(w);
  }
  const lead = d / 19 * skill;
  input.ax = foe.x + foe.vx * lead - dz / d * b.off; input.az = foe.z + foe.vz * lead + dx / d * b.off;
  const gap = d < 5.5 ? -1 : d > 8 ? 0.8 : 0;
  // Slide round the middle rather than backing into a corner.
  input.mx = dx / d * gap - dz / d * b.side * 0.8 - f.x / 16; input.mz = dz / d * gap + dx / d * b.side * 0.8 - f.z / 9;
  if (foe.fall || foe.shield > 0.2 || f.act) return input;
  const threat = abilityOf(foe), seen = threat && foe.act.phase === "windup" && foe.act.t > 0.24 - skill * 0.1;
  if (d < 2.6 && ready(f, "flare") && b.bold < 0.35 + skill * 0.4) input.press.push("guard");
  else if (((seen && d < 4) || d < 2.2) && ready(f, "flicker") && b.bold > 0.35) { input.ax = f.x - dx * 2 - dz * b.side; input.az = f.z - dz * 2 + dx * b.side; input.press.push("dash"); }
  else if (bracing(foe)) return input;
  else if (d < 8 && ready(f, "wildfire")) input.press.push("ultimate");
  else if (d < 10 && ready(f, "longYank") && b.bold > 0.75) input.press.push("power");
  else if (d < 8.5 && ready(f, "yank") && b.bold > 0.35) input.press.push("secondary");
  else if (d < 9.5) input.press.push("primary");
  return input;
}

const BRAINS = { knell: knellBrain, wick: wickBrain };
/** The brain for a fighter, plus what everyone should know: go for the bell, and stay inside the closing line. */
export function brainFor(f) {
  const own = BRAINS[f.champion];
  return own && ((w, me, skill) => {
    const input = own(w, me, skill), towards = (x, z) => { const d = Math.hypot(x - me.x, z - me.z) || 1; input.mx = (x - me.x) / d; input.mz = (z - me.z) / d; };
    const { zone } = w, { bell } = w.yard;
    if (zone && ((me.x - zone.x) / zone.rx) ** 2 + ((me.z - zone.z) / zone.rz) ** 2 > 0.6) towards(zone.x, zone.z);
    else if (w.bellUp && me.brain.bold > 0.45 && Math.hypot(me.x - bell.x, me.z - bell.z) > 1) towards(bell.x, bell.z);
    return input;
  });
}
