import test from "node:test";
import assert from "node:assert/strict";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { Bout } from "../src/match/bout.js";
import { brainFor } from "../src/sim/brains.js";
import { PLAYABLE } from "../src/sim/champions.js";

const WORKERS = 4, ROUNDS = 20;

/** Play computer 2v2 matches until there have been enough rounds, and return how long each one's fight lasted. */
function play(first) {
  const lengths = [];
  for (let seed = first; lengths.length < ROUNDS; seed += WORKERS) {
    const players = PLAYABLE.map((_, i) => ({ name: `P${i}`, champion: PLAYABLE[(i * (1 + seed % 3) + seed) % 4], side: i % 2, bot: i ? 0.45 : null }));
    const b = new Bout({ id: "x", players, seed: seed * 53 });
    let fight = 0;
    for (let i = 0; i < 60 * 900 && !b.over; i++) {
      if (b.m.phase === "fight") fight += 1 / 60;
      for (const e of b.tick(brainFor(b.mine)(b.world, b.mine, 0.45))) if (e.type === "phase" && e.phase === "over") { lengths.push(fight); fight = 0; }
      for (const f of b.world.fighters) if (![f.x, f.z, f.hp, f.energy].every(Number.isFinite)) throw new Error(`seed ${seed}: a fighter broke`);
    }
    if (!b.over) throw new Error(`seed ${seed}: the match never ended`);
  }
  return lengths;
}

if (!isMainThread) parentPort.postMessage(play(workerData));
else test("80 computer 2v2 rounds: nothing breaks and rounds stay short", async () => {
  const file = fileURLToPath(import.meta.url);
  const all = await Promise.all(Array.from({ length: WORKERS }, (_, i) => new Promise((done, fail) => new Worker(file, { workerData: i + 1 }).once("message", done).once("error", fail))));
  const lengths = all.flat();
  assert.ok(lengths.length >= WORKERS * ROUNDS); assert.ok(Math.max(...lengths) < 95, `longest ${Math.max(...lengths)}`); assert.ok(Math.min(...lengths) > 2);
});
