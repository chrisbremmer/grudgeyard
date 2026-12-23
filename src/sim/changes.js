// What the losing side can do to the yard between rounds. Every change treats both sides alike:
// the yard stays the same when you turn it by half a circle.
import { createYard, FIRST_YARD } from "./yard.js";

const pits = (yard, x, z, r) => yard.pits.push({ x, z, r }, { x: -x, z: -z, r });
const wall = (yard, ax, az, bx, bz) => yard.walls.push({ id: yard.walls.length, ax, az, bx, bz, outer: false, hp: 3, max: 3 });

export const CHANGES = {
  centrePit: { name: "Dig up the middle", line: "A big pit opens in the centre", apply: (y) => { y.pits.push({ x: 0, z: 0, r: 1.9 }); } },
  sidePits: { name: "Two more pits", line: "One near each long wall", apply: (y) => pits(y, 0.2, -5.7, 1.25) },
  cornerPits: { name: "Undermine the corners", line: "Pits open by the short walls", apply: (y) => pits(y, 10, 3.6, 1.2) },
  widerPits: { name: "Widen the pits", line: "Every pit grows", apply: (y) => { for (const p of y.pits) p.r += 0.55; } },
  pillars: { name: "Raise two walls", line: "Fresh stone to slam people into", apply: (y) => { wall(y, -4, 0.4, -4, 3.2); wall(y, 4, -3.2, 4, -0.4); } },
  crumble: { name: "Crack every wall", line: "All walls lose one hit", apply: (y) => { for (const w of y.walls) if (w.hp > 1) w.hp -= 1; } },
  openSides: { name: "Knock down the short walls", line: "The left and right sides are open", apply: (y) => { for (const w of y.walls) if (w.outer && Math.abs(w.ax) === 13 && Math.abs(w.bx) === 13) w.hp = 0; } },
  patch: { name: "Patch the walls", line: "Every wall is whole again", apply: (y) => { for (const w of y.walls) w.hp = w.max; } },
  rubber: { name: "Rubber walls", line: "Slams bounce you back across the yard", rule: "bouncy", apply() {} },
  grease: { name: "Grease the clay", line: "Everyone slides, and launches go further", rule: "slippery", apply() {} },
  moveBell: { name: "Move the bell", line: "The bell now rises between a pit and a wall", apply: (y) => { y.bell = { x: 0, z: 5.2 }; } },
  hurry: { name: "Close in sooner", line: "The yard starts shrinking 15 seconds earlier", rule: "hurry", apply() {} },
};

/** The yard after a list of changes. `hp` puts back the damage walls have already taken. */
export function buildYard(changes = [], hp = null) {
  const yard = createYard(FIRST_YARD);
  yard.bell = { x: 0, z: 0 };
  for (const id of changes) CHANGES[id].apply(yard);
  if (hp) yard.walls.forEach((w, i) => { if (Number.isFinite(hp[i])) w.hp = Math.max(0, Math.min(w.max, hp[i])); });
  return yard;
}
export const rulesFrom = (changes) => Object.fromEntries(changes.map((id) => CHANGES[id].rule).filter(Boolean).map((rule) => [rule, true]));

/** Wall health after one more change, starting from the walls as they stand now. */
export function wallsAfter(yard, id) {
  const next = structuredClone(yard);
  next.walls = next.walls.filter((w) => !w.built);
  CHANGES[id].apply(next);
  return next.walls.map((w) => w.hp);
}
