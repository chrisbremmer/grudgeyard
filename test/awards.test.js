import test from "node:test";
import assert from "node:assert/strict";
import { awards } from "../src/match/awards.js";
import { Bout } from "../src/match/bout.js";
import { brainFor } from "../src/sim/brains.js";

test("a real match gives up to three different awards, shared around", () => {
  let most = 0;
  for (let seed = 1; seed <= 4; seed++) {
    const b = new Bout({ id: "x", players: ["knell", "wick", "snip", "mortar"].map((champion, i) => ({ name: `P${i}`, champion })), seed, bot: 0.4 });
    for (let i = 0; i < 60 * 600 && !b.over; i++) b.tick(brainFor(b.mine)(b.world, b.mine, 0.4));
    const list = awards(b.players, b.stats);
    assert.equal(new Set(list.map((a) => a.title)).size, list.length); most = Math.max(most, list.length);
    if (list.length === 3) assert.ok(new Set(list.map((a) => a.who)).size > 1);
  }
  assert.equal(most, 3);
});
