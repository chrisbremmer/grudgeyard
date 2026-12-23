import test from "node:test";
import assert from "node:assert/strict";
import { twoComputers } from "./helpers/two-computers.js";
import { Bout } from "../src/match/bout.js";
import { buildYard, CHANGES } from "../src/sim/changes.js";
import { overVoid, toGround } from "../src/sim/yard.js";
import { createMatch, stepMatch, zoneAt, TIMES } from "../src/match/rules.js";

const both = (sides, phase) => sides.every((s) => s.m.phase === phase);

for (const [name, net] of Object.entries({ "a good link": { delay: 30, jitter: 8, loss: 0 }, "our measured link": { delay: 45, jitter: 20, loss: 0.02 }, "a bad link": { delay: 110, jitter: 50, loss: 0.08 } })) {
  test(`full matches finish and both sides agree over ${name}`, () => {
    for (let seed = 1; seed <= 5; seed++) {
      const g = twoComputers({ seed: seed * 101, champions: [["knell", "wick"], ["wick", "knell"], ["knell", "knell"], ["wick", "wick"]][seed % 4], ...net });
      let round = 0;
      const ended = g.run(600, { until: (sides) => {
        if (both(sides, "ready") && sides[0].round === sides[1].round && sides[0].round > round) {
          round = sides[0].round;
          const [a, b] = sides.map((s) => ({ walls: s.world.yard.walls.map((w) => w.hp), pits: s.world.yard.pits, rules: s.world.rules }));
          assert.deepEqual(a, b, `seed ${seed}, round ${round}: the yards differ`);
        }
        return both(sides, "end");
      } });
      assert.ok(ended, `seed ${seed} never finished: ${JSON.stringify(g.sides.map((s) => [s.m.phase, s.m.round, s.m.score]))}`);
      assert.deepEqual(g.sides[0].m.score, g.sides[1].m.score);
      assert.equal(Math.max(...g.sides[0].m.score), 3);
      for (const link of g.links) assert.ok(link.biggest < 3800, `message of ${link.biggest} bytes`);
      for (const s of g.sides) for (const f of s.world.fighters) assert.ok([f.x, f.z, f.hp].every(Number.isFinite));
    }
  });
}

test("damage adds up the same on both screens", () => {
  const g = twoComputers({ seed: 9, delay: 45, jitter: 20, loss: 0.05 });
  g.run(600, { until: (s) => both(s, "over") });
  g.run(1);
  for (const id of ["p0", "p1"]) {
    const seen = g.log.map((log) => log.filter((e) => e.id === id && ["hit", "slam", "burn"].includes(e.type)).map((e) => `${e.type}${e.damage}`));
    assert.deepEqual(seen[0], seen[1]);
  }
});

test("standing still, you see an attack's whole wind-up before it can hit you", () => {
  const g = twoComputers({ seed: 3, champions: ["knell", "knell"], delay: 60, jitter: 20 });
  const still = (s) => ({ mx: 0, mz: 0, ax: s.theirs.x, az: s.theirs.z, press: [], hold: false, cancel: false });
  g.run(4, { input: still });
  Object.assign(g.sides[0].mine, { x: 0, z: 0 }); Object.assign(g.sides[1].mine, { x: 2.3, z: 0 });
  g.run(0.6, { input: still }); g.log[1].length = 0;
  let pressed = false;
  g.run(1.5, { input: (s, i) => (i === 0 && !pressed ? ((pressed = true), { ...still(s), press: ["primary"] }) : still(s)) });
  const cast = g.log[1].find((e) => e.type === "cast"), hit = g.log[1].find((e) => e.type === "hit");
  assert.ok(cast && hit);
  assert.ok(hit.at - cast.at >= 230, `only ${hit.at - cast.at} ms of warning`);
  assert.equal(g.sides[1].mine.hp, 141);
});

test("blocking on your own screen always counts, whatever the attacker saw", () => {
  const g = twoComputers({ seed: 4, champions: ["knell", "knell"], delay: 90, jitter: 10 });
  const still = (s) => ({ mx: 0, mz: 0, ax: s.theirs.x, az: s.theirs.z, press: [], hold: false, cancel: false });
  g.run(4, { input: still });
  Object.assign(g.sides[0].mine, { x: 0, z: 0 }); Object.assign(g.sides[1].mine, { x: 2.3, z: 0 });
  g.run(0.6, { input: still });
  let pressed = false, braced = false;
  g.run(1.5, { input: (s, i) => {
    if (i === 0 && !pressed) { pressed = true; return { ...still(s), press: ["primary"] }; }
    if (i === 1 && !braced && s.theirs.act?.t > 0.2) { braced = true; return { ...still(s), press: ["guard"] }; } // the last moment
    return still(s);
  } });
  assert.ok(braced);
  assert.equal(g.sides[1].mine.hp, 150, "the defender took no damage");
  assert.ok(g.sides[0].mine.hp < 150, "and the attacker was thrown back");
});

test("nonsense from the network is ignored", () => {
  const make = () => new Bout({ id: "x", me: 1, host: false, players: [{ champion: "knell" }, { champion: "wick" }] });
  const b = make(), idle = { mx: 0, mz: 0, ax: 0, az: 0, press: [], hold: false, cancel: false };
  const junk = [null, 5, "hi", {}, { k: "x" }, { k: "x", c: "1" }, { k: "x", c: 1, s: "no", e: 4, m: { r: 1, f: "nope" } }, { k: "x", c: 2, s: { 0: [[1, 1, 1e9, 0, 0, 0, 0, 0, 0], [NaN], null], 1: [[1, 1, 0, 0, 0, 0, 0, 0, 0]], constructor: 4 }, e: [null, [1, 1, 1, 0, null], [1, 0, 1, 0, { type: "release", ability: "constructor", x: 0, z: 0, dx: 1, dz: 0, tx: 0, tz: 0 }]] },
    { k: "x", c: 3, e: [[2, 0, 1, 0, { type: "hit", damage: -500, x: 0, z: 0 }], [3, 0, 1, 0, { type: "wall", wall: "__proto__", x: 0, z: 0, power: 9 }], [4, 0, 1, 0, { type: "reflect", ability: "toString", x: 0, z: 0, dx: 1, dz: 0 }]] },
    { k: "x", c: 4, m: { r: 2, f: "ready", t: 0, s: [0, 0], x: ["constructor"], w: null, o: [], q: null, n: null, b: [0, 1, null, 0, 0, null] } }, { k: "other", c: 9 },
    { k: "x", c: 10, a: null, h: { 0: [1e9, 5], 1: [0, 0] }, u: ["a", 1, 99, -1], p: [1, 1] }, { k: "x", c: 11, e: [[5, 0, 1, 1, { type: "ko", x: 0, z: 0 }], [6, 0, 1, 0, { type: "claim", ability: "toll", target: "p0", x: 0, z: 0, dx: 1, dz: 0 }]] }];
  for (const j of junk) { b.receive(j); for (let i = 0; i < 20; i++) b.tick(idle); }
  assert.equal(b.m.round, 1); assert.equal(b.mine.hp, 125); assert.equal(b.theirs.hp, 150);
});

test("a short drop-out heals itself, with nothing lost", () => {
  const g = twoComputers({ seed: 12, delay: 40, jitter: 10, loss: 0 });
  g.run(6); g.net.cut = true; g.run(1.2); g.net.cut = false;
  assert.ok(g.run(600, { until: (s) => both(s, "end") }));
  assert.deepEqual(g.sides[0].m.score, g.sides[1].m.score);
});

test("every arena change is fair to both sides and leaves safe ground at the spawns and the bell", () => {
  const ids = Object.keys(CHANGES);
  for (const id of [...ids, null]) {
    const yard = buildYard(id ? [id] : ids);
    for (const x of [-8.4, 8.4]) assert.ok(!overVoid(yard, x, 0), `${id}: spawn over a drop`);
    for (const p of yard.pits) assert.ok(yard.pits.some((q) => Math.hypot(p.x + q.x, p.z + q.z) < 1e-6 && q.r === p.r), `${id}: pits favour one side`);
    const safe = toGround(yard, yard.bell.x, yard.bell.z, 0.3);
    assert.ok(!overVoid(yard, safe.x, safe.z));
  }
});

test("a mutual knockout scores for nobody", () => {
  const m = createMatch({ id: "m" }), seen = (dead) => ({ dead, inRing: [false, false], pick: null });
  while (m.phase === "ready") stepMatch(m, 1 / 60, seen([false, false]));
  stepMatch(m, 1 / 60, seen([true, false]));
  while (m.phase === "fight") stepMatch(m, 1 / 60, seen([true, true]));
  assert.equal(m.winner, null); assert.deepEqual(m.score, [0, 0]);
});

test("the closing line always ends a round by 90 seconds", () => {
  const m = { phase: "fight", t: TIMES.close + TIMES.shrink + TIMES.vanish, changes: [] };
  assert.ok(m.t < 80 && zoneAt(m, { x: 0, z: 0 }).rx < 0.1);
  assert.equal(zoneAt({ ...m, t: 10 }, { x: 0, z: 0 }), null);
});
