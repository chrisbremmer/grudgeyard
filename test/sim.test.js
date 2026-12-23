import test from "node:test";
import assert from "node:assert/strict";
import { createWorld, step, DT } from "../src/sim/world.js";
import { think as knellBrain, dummyBrain } from "../src/sim/brains.js";
import { overVoid } from "../src/sim/yard.js";
import { CHAMPIONS } from "../src/sim/champions.js";
import { RULES } from "../src/sim/combat.js";

const K = CHAMPIONS.knell.abilities;
const aimAt = (o, extra = {}) => ({ mx: 0, mz: 0, ax: o.x, az: o.z, press: [], hold: false, cancel: false, ...extra });
function duel(at = {}, foeAt = {}, foe = "dummy") {
  const w = createWorld({ fighters: [
    { id: "me", champion: "knell", team: 0, x: 0, z: 0, ...at },
    { id: "foe", champion: foe, team: 1, x: 2, z: 0, ...foeAt },
  ] });
  return { w, me: w.fighters[0], foe: w.fighters[1] };
}
/** Press once, then run for some seconds. Returns every event. */
function run(w, seconds, inputs = () => ({}), first = null) {
  const all = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) all.push(...step(w, i === 0 && first ? first : inputs(i)));
  return all;
}
const of = (events, type) => events.filter((e) => e.type === type);

test("a swing hits after its wind-up, not before", () => {
  const { w, me, foe } = duel();
  const early = run(w, K.toll.windup - 0.05, () => ({}), { me: aimAt(foe, { press: ["primary"] }) });
  assert.equal(of(early, "hit").length, 0);
  const late = run(w, 0.15, () => ({ me: aimAt(foe) }));
  assert.equal(of(late, "hit").length, 1);
  assert.equal(foe.hp, 100 - K.toll.damage);
  assert.equal(me.energy, K.toll.energy);
});

test("a swing misses someone behind you", () => {
  const { w, foe } = duel();
  run(w, 0.6, () => ({ me: aimAt({ x: -5, z: 0 }) }), { me: aimAt({ x: -5, z: 0 }, { press: ["primary"] }) });
  assert.equal(foe.hp, 100);
});

test("walking never drops you into a pit or through a wall", () => {
  const { w, me } = duel({ x: -3, z: 2.6 }, { x: 10, z: 0 });
  run(w, 3, () => ({ me: aimAt({ x: -20, z: 2.6 }, { mx: -1 }) }));
  assert.equal(me.fall, null);
  assert.ok(!overVoid(w.yard, me.x, me.z));
  run(w, 4, () => ({ me: aimAt({ x: 0, z: -20 }, { mz: -1 }) }));
  assert.ok(me.z > -8 && !overVoid(w.yard, me.x, me.z));
});

test("Ring Out slams someone into a wall, which hurts, stuns and cracks it", () => {
  const { w, foe } = duel({ x: 7, z: 0 }, { x: 9, z: 0 });
  const events = run(w, 1, () => ({ me: aimAt({ x: 20, z: 0 }) }), { me: aimAt(foe, { press: ["secondary"] }) });
  const [hit] = of(events, "slam");
  assert.ok(hit && !hit.broke);
  assert.equal(w.yard.walls[hit.wall].hp, 2);
  assert.equal(foe.hp, 100 - K.ringOut.damage - hit.damage);
  assert.equal(of(events, "fall").length, 0);
});

test("a wall breaks on the third slam and stays broken", () => {
  const { w, me, foe } = duel();
  let events = [];
  for (let i = 0; i < 3; i++) {
    Object.assign(me, { x: 7, z: 2, cooldowns: {}, act: null }); Object.assign(foe, { x: 9, z: 2, hp: 100, stun: 0, fall: null, shield: 0 });
    events.push(...run(w, 1, () => ({ me: aimAt({ x: 20, z: 2 }) }), { me: aimAt(foe, { press: ["secondary"] }) }));
  }
  const slams = of(events, "slam");
  assert.deepEqual(slams.map((e) => e.broke), [false, false, true]);
  assert.equal(w.yard.walls[slams[2].wall].hp, 0);
  assert.equal(of(events, "fall").length, 1, "the third one flies out of the yard");
  run(w, 5);
  assert.equal(w.yard.walls[slams[2].wall].hp, 0);
});

test("Smash Out goes straight through a fresh wall and costs energy", () => {
  const { w, me, foe } = duel({ x: 7, z: 2 }, { x: 9, z: 2 });
  me.energy = 60;
  const events = run(w, 1.2, () => ({ me: aimAt({ x: 20, z: 2 }) }), { me: aimAt(foe, { press: ["power"] }) });
  assert.ok(of(events, "slam")[0].broke);
  assert.equal(of(events, "fall").length, 1);
});

test("a launch into a pit costs health and puts you back on solid ground", () => {
  const { w, foe } = duel({ x: -1.5, z: 2.6 }, { x: -3.4, z: 2.6 });
  const events = run(w, 2, () => ({ me: aimAt({ x: -12, z: 2.6 }) }), { me: aimAt(foe, { press: ["secondary"] }) });
  assert.equal(of(events, "fall").length, 1);
  assert.equal(of(events, "climb").length, 1);
  assert.equal(foe.hp, 100 - K.ringOut.damage - RULES.pitDamage);
  assert.ok(!overVoid(w.yard, foe.x, foe.z));
});

test("someone falling into a pit stays inside it", () => {
  const { w, me, foe } = duel({ x: -1.5, z: 2.6 }, { x: -3.4, z: 2.6 });
  const pit = w.yard.pits[0];
  let ticks = 0;
  run(w, 1.4, () => { if (foe.fall && foe.fall.t > 0.2) { ticks++; assert.ok(Math.hypot(foe.x - pit.x, foe.z - pit.z) < pit.r); } return { me: aimAt({ x: -12, z: 2.6 }) }; }, { me: aimAt(foe, { press: ["secondary"] }) });
  assert.ok(ticks > 10);
});

test("Brace throws a melee attacker back and takes no damage", () => {
  const { w, me, foe } = duel({}, {}, "knell");
  run(w, 0.8, () => ({ me: aimAt(foe), foe: aimAt(me) }), { me: aimAt(foe, { press: ["guard"] }), foe: aimAt(me, { press: ["primary"] }) });
  assert.equal(me.hp, CHAMPIONS.knell.hp);
  assert.equal(foe.hp, CHAMPIONS.knell.hp - K.brace.damage);
  assert.ok(foe.x > 3);
});

test("Brace sends a brick back to whoever threw it", () => {
  const { w, me, foe } = duel({ x: -4 }, { x: 4 });
  const events = run(w, 3, (i) => ({ me: aimAt(foe, { press: i === 65 ? ["guard"] : [] }), foe: aimAt(me) }), { foe: aimAt(me, { press: ["primary"] }) });
  assert.equal(of(events, "counter").length, 1);
  assert.equal(me.hp, CHAMPIONS.knell.hp);
  assert.ok(foe.hp <= 88);
});

test("Heave dodges a brick in the air", () => {
  const { w, me, foe } = duel({ x: -4 }, { x: 4 });
  run(w, 2.5, (i) => ({ me: aimAt({ x: -3.5, z: 0 }, { press: i === 60 ? ["dash"] : [] }), foe: aimAt(me) }), { foe: aimAt(me, { press: ["primary"] }) });
  assert.equal(me.hp, CHAMPIONS.knell.hp);
});

test("cancelling a wind-up keeps the energy and stops the hit", () => {
  const { w, me, foe } = duel();
  me.energy = 100;
  run(w, 0.1, () => ({ me: aimAt(foe) }), { me: aimAt(foe, { press: ["power"] }) });
  run(w, 1, () => ({ me: aimAt(foe) }), { me: aimAt(foe, { cancel: true }) });
  assert.equal(foe.hp, 100);
  assert.equal(me.energy, 100);
});

test("a press just before you can act still counts", () => {
  const { w, foe } = duel();
  const total = K.toll.windup + K.toll.active + K.toll.recover;
  const again = Math.round((total - 0.1) / DT);
  const events = run(w, 1.4, (i) => ({ me: aimAt(foe, { press: i === again ? ["primary"] : [] }) }), { me: aimAt(foe, { press: ["primary"] }) });
  assert.equal(of(events, "hit").length, 2);
});

test("Last Call lands where it was aimed, after a warning", () => {
  const { w, me, foe } = duel({}, { x: 5 });
  me.energy = 100;
  const events = run(w, 2, () => ({ me: aimAt(foe) }), { me: aimAt(foe, { press: ["ultimate"] }) });
  assert.equal(of(events, "bellLands").length, 1);
  assert.ok(foe.hp <= 100 - K.lastCall.damage);
  assert.equal(me.energy < 100, true);
});

test("the same seed and inputs give the same fight, even after saving and loading", () => {
  const make = () => createWorld({ seed: 7, fighters: [{ id: "a", champion: "knell", team: 0, x: -5, z: 0 }, { id: "b", champion: "knell", team: 1, x: 5, z: 0 }] });
  const go = (w, n) => { for (let i = 0; i < n; i++) step(w, Object.fromEntries(w.fighters.map((f) => [f.id, knellBrain(w, f)]))); return w; };
  const straight = go(make(), 1200);
  const resumed = go(JSON.parse(JSON.stringify(go(make(), 600))), 600);
  assert.deepEqual(JSON.parse(JSON.stringify(resumed)), JSON.parse(JSON.stringify(straight)));
});

test("200 bot fights: nothing breaks, nobody gets lost, somebody always wins", () => {
  const seconds = [], wins = [0, 0];
  for (let seed = 1; seed <= 200; seed++) {
    const w = createWorld({ seed: seed * 7919, fighters: [{ id: "a", champion: "knell", team: 0, x: -5, z: 0 }, { id: "b", champion: seed % 4 ? "knell" : "dummy", team: 1, x: 5, z: 0 }] });
    let over = null;
    for (let i = 0; i < 120 / DT && !over; i++) {
      const events = step(w, { a: knellBrain(w, w.fighters[0]), b: w.fighters[1].champion === "dummy" ? dummyBrain(w, w.fighters[1], "throw") : knellBrain(w, w.fighters[1]) });
      for (const f of w.fighters) {
        assert.ok([f.x, f.z, f.kx, f.kz, f.vx, f.hp, f.energy].every(Number.isFinite), `seed ${seed}`);
        assert.ok(f.dead || f.fall || f.air || !overVoid(w.yard, f.x, f.z), `seed ${seed}: standing on nothing`);
      }
      over = events.find((e) => e.type === "ko");
    }
    assert.ok(over, `seed ${seed} never ended`);
    if (seed % 4) { seconds.push(w.time); wins[over.id === "a" ? 1 : 0]++; }
  }
  seconds.sort((a, b) => a - b);
  console.log(`bot fights: median ${seconds[seconds.length >> 1].toFixed(1)} s, longest ${seconds.at(-1).toFixed(1)} s, wins ${wins}`);
});
