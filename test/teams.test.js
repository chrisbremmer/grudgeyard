import test from "node:test";
import assert from "node:assert/strict";
import { twoComputers as computers } from "./helpers/two-computers.js";
import { Bout } from "../src/match/bout.js";
import { PLAYABLE } from "../src/sim/champions.js";
import { brainFor } from "../src/sim/brains.js";

const team = (bots, seed = 0) => [0, 1, 2, 3].map((i) => ({ name: `P${i}`, champion: PLAYABLE[(i * 3 + seed) % 4], side: i % 2, bot: bots.includes(i) ? 0.45 : null }));
const every = (g, phase) => g.sides.every((s, i) => g.net.gone.has(i) || s.m.phase === phase);
const net = { delay: 50, jitter: 20, loss: 0.04 };

function agree(g) {
  const live = g.sides.filter((_, i) => !g.net.gone.has(i));
  for (const s of live) {
    assert.deepEqual(s.m.score, live[0].m.score);
    assert.deepEqual(s.m.changes, live[0].m.changes);
    assert.deepEqual(s.world.yard.walls.filter((w) => !w.built).map((w) => w.hp), live[0].world.yard.walls.filter((w) => !w.built).map((w) => w.hp));
  }
  for (const link of g.links) assert.ok(link.biggest < 3500, `message of ${link.biggest} bytes`);
}

for (const [name, bots] of Object.entries({ "four people": [], "three people and a computer": [3], "two people on opposite sides, a computer each": [2, 3], "two people against two computers": [1, 3] })) {
  test(`2v2 with ${name} finishes with everyone agreeing`, () => {
    for (let seed = 1; seed <= 2; seed++) {
      const g = computers({ seed: seed * 37, players: team(bots, seed), ...net });
      assert.ok(g.run(900, { until: () => every(g, "end") }), JSON.stringify(g.sides.map((s) => [s.m.phase, s.m.round, s.m.score])));
      g.run(0.5); agree(g);
    }
  });
}

test("everyone sees the same damage to every fighter", () => {
  const g = computers({ seed: 5, players: team([3]), ...net });
  g.run(300, { until: () => every(g, "over") }); g.run(1);
  for (const id of ["p0", "p1", "p2", "p3"]) {
    const seen = g.log.map((log) => log.filter((e) => e.round === 1 && e.id === id && ["hit", "slam", "burn", "ko"].includes(e.type)).map((e) => e.type + (e.damage ?? "")));
    for (const s of seen) assert.deepEqual(s, seen[0], id);
  }
});

test("when someone leaves a 2v2, a computer plays on for them and the match still finishes", () => {
  for (const seed of [3, 4]) {
    const g = computers({ seed, players: team([3], seed), ...net });
    g.run(8); g.net.gone.add(1); g.run(0.5);
    g.sides[0].standIn(1, 0.4);
    assert.ok(g.run(900, { until: () => every(g, "end") }));
    assert.equal(g.sides[2].players[1].bot, 0, "the guests were told");
    g.run(0.5); agree(g);
  }
});

test("a round lasts until a whole side is down, and teammates can't hurt each other", () => {
  const b = new Bout({ id: "x", players: team([1, 2, 3]), seed: 8 });
  let lastStand = 0;
  for (let i = 0; i < 60 * 600 && !b.over; i++) {
    if (b.m.phase === "pick" && b.m.chooser === 0) b.choose(0);
    for (const e of b.tick(brainFor(b.mine)(b.world, b.mine, 0.5))) if (e.type === "hit") assert.notEqual(Number(e.id[1]) % 2, Number(e.by[1]) % 2);
    const down = b.world.fighters.map((f) => f.dead);
    if (b.m.phase === "fight" && down.filter(Boolean).length === 1) lastStand++;
  }
  assert.ok(b.over && lastStand > 60);
});

test("ringing the bell restores your health on the other person's screen too", () => {
  const g = computers({ seed: 6, champions: ["knell", "knell"], delay: 50, jitter: 10, loss: 0 });
  const still = (s) => ({ mx: 0, mz: 0, ax: s.theirs.x, az: s.theirs.z, press: [], hold: false, cancel: false });
  g.run(4, { input: still });
  g.sides[0].mine.hp = 100; Object.assign(g.sides[0].mine, { x: 0, z: 0 });
  g.run(13, { input: still });
  assert.equal(g.sides[0].mine.hp, 114);
  assert.equal(g.sides[1].theirs.hp, 114);
});

test("60 computer 2v2 rounds: nothing breaks and rounds stay short", () => {
  const lengths = [];
  for (let seed = 1; lengths.length < 60; seed++) {
    const b = new Bout({ id: "x", players: team([1, 2, 3], seed), seed: seed * 53 });
    for (let i = 0; i < 60 * 900 && !b.over; i++) for (const e of b.tick(brainFor(b.mine)(b.world, b.mine, 0.45))) if (e.type === "phase" && e.from === "fight") lengths.push((i % 1e9) && b.world.time);
    assert.ok(b.over);
  }
  assert.ok(Math.max(...lengths) < 95, `longest ${Math.max(...lengths)}`);
});
