import test from "node:test";
import assert from "node:assert/strict";
import { createWorld, step } from "../src/sim/world.js";
import { CHAMPIONS, PLAYABLE } from "../src/sim/champions.js";
import { BEHAVIOURS } from "../src/sim/behaviours.js";
import { LEVELS, brainFor } from "../src/sim/brains.js";
import { LESSONS } from "../src/game/lessons.js";
import { twoComputers } from "./helpers/two-computers.js";
import { Bout } from "../src/match/bout.js";

const still = { mx: 0, mz: 0, ax: 99, az: 0, press: [], hold: false, cancel: false };
function scene(champion, foe = "dummy", gap = 2) {
  const w = createWorld({ fighters: [{ id: "a", champion, team: 0, x: 0, z: 0 }, { id: "b", champion: foe, team: 1, x: gap, z: 0 }] });
  w.fighters[0].energy = 100;
  return w;
}
function run(w, ticks, press = null, more = {}) {
  const events = [];
  for (let i = 0; i < ticks; i++) events.push(...step(w, { a: { ...still, press: i === 0 && press ? [press] : [], ...more } }));
  return events;
}

test("every fighter is complete: a behaviour for each move, a slot for each button, and lessons", () => {
  for (const id of PLAYABLE) {
    const def = CHAMPIONS[id];
    assert.deepEqual(Object.keys(def.slots).sort(), ["dash", "guard", "power", "primary", "secondary", "ultimate"]);
    for (const move of Object.values(def.slots)) assert.ok(BEHAVIOURS[def.abilities[move].kind], `${id} ${move}`);
    assert.ok(def.job && def.ai && LESSONS[id].length > 5);
  }
});

test("Cross Stitch goes through someone and throws them behind you", () => {
  const w = scene("snip"), events = run(w, 60, "secondary"), [a, b] = w.fighters;
  assert.equal(events.filter((e) => e.type === "hit").length, 1);
  assert.ok(a.x > 2 && b.x < 0, `${a.x} ${b.x}`);
});

test("a swing at two people stops when the first one blocks it", () => {
  const w = createWorld({ fighters: [{ id: "a", champion: "knell", team: 0, x: 0, z: 0 }, { id: "b", champion: "knell", team: 1, x: 1.8, z: -0.5 }, { id: "c", champion: "wick", team: 1, x: 1.8, z: 0.8 }] });
  step(w, { a: { ...still, press: ["primary"] } });
  for (let i = 0; i < 30; i++) step(w, { a: still, b: { ...still, ax: 0, press: i === 8 ? ["guard"] : [] } });
  assert.ok(w.fighters[0].hp < 150); assert.equal(w.fighters[1].hp, 150); assert.equal(w.fighters[2].hp, 125);
});

test("Ribbons hits five times and only the last one launches", () => {
  const w = scene("snip"), hits = run(w, 110, "ultimate").filter((e) => e.type === "hit");
  assert.equal(hits.length, 5);
  assert.deepEqual(hits.map((e) => e.launch > 0), [false, false, false, false, true]);
});

test("Raise puts up a wall that stops bricks, can be broken, and crumbles by itself", () => {
  const w = scene("mortar", "dummy", 8), n = w.yard.walls.length;
  run(w, 20, "guard");
  assert.equal(w.yard.walls.length, n + 1);
  w.bricks.push({ id: 900, from: "lob", by: "b", team: 1, x: 5, z: 0, dx: -1, dz: 0, speed: 15, left: 20, ability: CHAMPIONS.wick.abilities.ember });
  const hp = w.fighters[0].hp; run(w, 40);
  assert.equal(w.fighters[0].hp, hp);
  const events = run(w, 60 * 9);
  assert.ok(events.some((e) => e.type === "crumbles"));
  assert.equal(w.yard.walls.length, n);
});

test("Boxed In throws whoever is inside against its walls", () => {
  const w = scene("mortar", "dummy", 5), events = run(w, 150, "ultimate", { ax: 5.6 });
  assert.ok(events.some((e) => e.type === "slam" && e.id === "b" && typeof e.wall === "string"));
});

test("walls fighters build never carry into the next round", () => {
  const b = new Bout({ id: "x", players: [{ name: "a", champion: "mortar" }, { name: "b", champion: "mortar" }], seed: 5, bot: 0.5 });
  let most = 0;
  for (let i = 0; i < 60 * 400 && !b.over; i++) {
    b.tick(brainFor(b.mine)(b.world, b.mine, 0.5));
    most = Math.max(most, b.world.yard.walls.filter((w) => w.built).length);
    if (b.m.walls) assert.ok(b.m.walls.length <= b.world.yard.walls.length);
    if (b.m.phase === "ready") assert.ok(!b.world.yard.walls.some((w) => w.built));
  }
  assert.ok(b.over && most > 0);
});

const pairs = [["snip", "mortar"], ["mortar", "wick"], ["knell", "snip"], ["mortar", "mortar"], ["wick", "snip"]];
pairs.forEach((champions, i) => test(`online, ${champions.join(" against ")} ends with the same result on both screens`, () => {
  const g = twoComputers({ seed: 700 + i, champions, delay: 50, jitter: 25, loss: 0.05 });
  assert.ok(g.run(600, { until: (s) => s.every((x) => x.m.phase === "end") }));
  assert.deepEqual(g.sides[0].m.score, g.sides[1].m.score);
  assert.deepEqual(...g.sides.map((s) => s.world.yard.walls.filter((w) => !w.built).map((w) => w.hp)));
  for (const link of g.links) assert.ok(link.biggest < 3800, `message of ${link.biggest} bytes`);
}));

test("harder computers beat easier ones", () => {
  const rounds = (strong, weak) => {
    let won = 0, lost = 0;
    for (let s = 1; s <= 8; s++) {
      const b = new Bout({ id: "x", players: [0, 1].map((i) => ({ name: "x", champion: PLAYABLE[(s + i) % 4] })), seed: s * 31, bot: weak });
      for (let i = 0; i < 60 * 400 && !b.over; i++) b.tick(brainFor(b.mine)(b.world, b.mine, strong));
      won += b.m.score[0]; lost += b.m.score[1];
    }
    return won / (won + lost);
  };
  assert.ok(rounds(LEVELS.normal.skill, LEVELS.easy.skill) > 0.6);
  assert.ok(rounds(LEVELS.hard.skill, LEVELS.normal.skill) > 0.55);
});
