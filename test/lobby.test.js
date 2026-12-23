import test from "node:test";
import assert from "node:assert/strict";
import { Lobby, cleanName } from "../src/net/lobby.js";
import { brainFor } from "../src/sim/brains.js";

/** A pretend live channel in fast-forward: 15 deliveries a second, 45 ms each way. */
function world(ids, mode = "duel") {
  let now = 0;
  const state = new Map(), rooms = new Map(), flying = [];
  for (const id of ids) state.set(id, { peer: id, kind: "viewer", isMe: false, guest: false, presence: Object.freeze({}) });
  const people = ids.map((id) => {
    const seen = new Map([...state].map(([k, v]) => [k, v])); let handler = null, mine = {}, offered = null, gone = false;
    const view = () => [...seen.values()].map((p) => ({ ...p, sameTab: p.peer === id, isMe: p.peer === id }));
    const room = {
      peers: view, onPeers(fn) { handler = fn; fn({ peers: view(), left: [] }); return () => { handler = null; }; },
      async presence(patch) {
        assert.ok(new TextEncoder().encode(JSON.stringify({ ...mine, ...patch })).length <= 4096, "message too big");
        const noNull = (v) => { if (v && typeof v === "object") for (const x of Object.values(v)) { assert.notEqual(x, null, "nested null"); noNull(x); } };
        for (const v of Object.values(patch)) noNull(v);
        for (const [k, v] of Object.entries(patch)) { if (v === null) delete mine[k]; else mine[k] = v; }
        offered = JSON.stringify(mine);
      },
      get offered() { const o = offered; offered = null; return o; },
      take(from, text) { if (gone) return; seen.set(from, { ...seen.get(from) ?? { peer: from, kind: "viewer" }, presence: Object.freeze(JSON.parse(text)) }); handler?.({ peers: view(), left: [] }); },
      lose(from) { const p = seen.get(from); seen.delete(from); handler?.({ peers: view(), left: [p] }); },
    };
    rooms.set(id, room);
    const me = { id, room, bout: null, ends: [], swaps: [], matches: 0, frozen: false, close() { gone = me.closed = true; me.frozen = true; for (const [other, r] of rooms) if (other !== id) r.lose(id); } };
    me.lobby = new Lobby({ room, build: 6, now: () => now, random: () => 0.37, onMatch: (b) => { me.bout = b; me.matches++; }, onEnd: (why) => { me.bout = null; me.ends.push(why); }, onSwap: (name) => me.swaps.push(name) });
    me.lobby.me = { name: id, champion: "knell", changesOn: true, mode, skill: 0.35 };
    return me;
  });
  let nextSend = 0, cut = false;
  return {
    people, get now() { return now; }, cut(v) { cut = v; },
    run(seconds, until = () => false) {
      for (const end = now + seconds * 1000; now < end;) {
        now += 1000 / 60;
        for (const p of people) {
          if (p.frozen) continue;
          if (p.bout && !p.lobby.waiting) { const f = p.bout.mine; if (p.bout.m.phase === "pick" && p.bout.m.t > 1) p.bout.choose(0); if (p.bout) p.bout.tick(brainFor(f)(p.bout.world, f, 0.6)); }
          if (Math.round(now * 0.06) % 2 === 0) p.lobby.update();
        }
        if (now > nextSend) { nextSend = now + 67; for (const p of people) { const text = p.room.offered; if (text && !cut) flying.push([now + 45, p.id, text]); } }
        while (flying.length && flying[0][0] <= now) { const [, from, text] = flying.shift(); if (!people.find((p) => p.id === from).closed) for (const p of people) if (p.id !== from) p.room.take(from, text); }
        if (until()) return true;
      }
      return false;
    },
  };
}

test("two ready people get one match, with one host, and can finish and rematch with new fighters", () => {
  const w = world(["bea", "abe"]), [bea, abe] = w.people;
  w.run(1); bea.lobby.setReady(true); w.run(1); assert.equal(bea.bout, null);
  abe.lobby.setReady(true);
  assert.ok(w.run(2, () => abe.bout && bea.bout));
  w.run(1);
  assert.ok(abe.bout.host && !bea.bout.host); assert.equal(abe.bout.id, bea.bout.id);
  assert.ok(w.run(500, () => abe.bout.over && bea.bout.over));
  assert.deepEqual(abe.bout.m.score, bea.bout.m.score);
  bea.lobby.me.champion = "wick"; bea.lobby.again(); w.run(2); assert.equal(bea.matches, 1, "one person can't rematch alone");
  abe.lobby.again();
  assert.ok(w.run(3, () => abe.matches === 2 && bea.matches === 2));
  w.run(2);
  for (const p of [abe, bea]) { assert.deepEqual(p.bout.players.map((x) => x.champion), ["knell", "wick"]); assert.equal(p.lobby.waiting, null); }
  assert.ok(w.run(500, () => abe.bout.over && bea.bout.over));
  assert.deepEqual([abe.ends, bea.ends], [[], []]);
});

test("with four people ready at once, everyone lands in exactly one match", () => {
  const w = world(["d", "b", "a", "c"]);
  w.run(0.5); for (const p of w.people) p.lobby.setReady(true);
  assert.ok(w.run(12, () => w.people.every((p) => p.bout)));
  w.run(1);
  const ids = w.people.map((p) => p.bout.id);
  assert.equal(new Set(ids).size, 2);
  for (const id of new Set(ids)) assert.equal(w.people.filter((p) => p.bout.id === id && p.bout.host).length, 1);
});

test("different builds never play each other", () => {
  const w = world(["a", "b"]); w.people[0].lobby.build = 5;
  for (const p of w.people) p.lobby.setReady(true);
  w.run(6); assert.ok(w.people.every((p) => !p.bout)); assert.ok(w.people[1].lobby.people()[0].wrongBuild);
});

for (const who of ["host", "guest"]) test(`if the ${who} closes the page, the other goes back to the yard`, () => {
  const w = world(["a", "b"]); for (const p of w.people) p.lobby.setReady(true);
  w.run(6); const [quits, stays] = who === "host" ? w.people : [...w.people].reverse();
  quits.close(); w.run(1); assert.equal(stays.lobby.waiting, "quiet"); w.run(5);
  assert.deepEqual(stays.ends, ["gone"]); assert.equal(stays.bout, null);
});

test("a short cut pauses both sides, then the same match carries on", () => {
  const w = world(["a", "b"]); for (const p of w.people) p.lobby.setReady(true);
  w.run(8); w.cut(true); w.run(6);
  assert.ok(w.people.every((p) => p.lobby.waiting === "quiet")); const at = w.people[0].bout.clock;
  w.run(2); assert.equal(w.people[0].bout.clock, at, "paused");
  w.cut(false); w.run(1);
  assert.ok(w.people.every((p) => p.lobby.waiting === null));
  assert.ok(w.run(500, () => w.people.every((p) => p.bout.over)));
  assert.deepEqual(w.people[0].bout.m.score, w.people[1].bout.m.score);
});

test("a cut that never heals ends the match for both", () => {
  const w = world(["a", "b"]); for (const p of w.people) p.lobby.setReady(true);
  w.run(8); w.cut(true); w.run(17);
  assert.deepEqual(w.people.map((p) => p.ends), [["lost"], ["lost"]]);
});

test("someone hiding their window pauses the fight without costing them anything", () => {
  const w = world(["a", "b"]), [a, b] = w.people; for (const p of w.people) p.lobby.setReady(true);
  w.run(8); b.lobby.setHidden(true); b.frozen = true; w.run(1.2); assert.ok(["hidden", "quiet"].includes(a.lobby.waiting));
  w.run(5); b.frozen = false; b.lobby.setHidden(false); w.run(1.5);
  assert.equal(a.lobby.waiting, null); assert.ok(w.run(500, () => a.bout?.over && b.bout?.over));
  assert.deepEqual(a.bout.m.score, b.bout.m.score);
});

test("leaving from the end screen tells the other person", () => {
  const w = world(["a", "b"]), [a, b] = w.people; for (const p of w.people) p.lobby.setReady(true);
  w.run(500, () => a.bout?.over && b.bout?.over); a.lobby.leave(); w.run(1);
  assert.deepEqual(b.ends, ["left"]);
});

test("four people in 2v2 share one match, finish it and rematch", () => {
  const w = world(["d", "b", "a", "c"], "pairs"); w.run(0.5);
  for (const p of w.people) p.lobby.setReady(true);
  assert.ok(w.run(4, () => w.people.every((p) => p.bout)), "starts without waiting once four are ready"); w.run(1);
  assert.equal(new Set(w.people.map((p) => p.bout.id)).size, 1); assert.equal(w.people.filter((p) => p.bout.host).length, 1);
  const { players } = w.people[0].bout; assert.equal(players.filter((p) => p.side === 0).length, 2); assert.ok(players.every((p) => p.bot === null));
  for (const p of w.people) assert.equal(p.bout.players[p.bout.me].name, p.id);
  assert.ok(w.run(600, () => w.people.every((p) => p.bout?.over)));
  for (const p of w.people) assert.deepEqual(p.bout.m.score, w.people[0].bout.m.score);
  for (const p of w.people) p.lobby.again();
  assert.ok(w.run(4, () => w.people.every((p) => p.matches === 2))); w.run(3);
  assert.ok(w.people.every((p) => p.lobby.waiting === null && p.bout.id === w.people[0].bout.id)); assert.deepEqual(w.people.flatMap((p) => p.ends), []);
});

test("two or three people in 2v2 wait a moment, then computers fill in", () => {
  for (const ids of [["a", "b"], ["a", "b", "c"]]) {
    const w = world(ids, "pairs"); for (const p of w.people) p.lobby.setReady(true);
    w.run(ids.length === 2 ? 3 : 3); assert.ok(w.people.every((p) => !p.bout)); assert.ok(w.people[0].lobby.startsIn > 0);
    assert.ok(w.run(5, () => w.people.every((p) => p.bout))); w.run(2);
    const { players } = w.people[0].bout; assert.equal(players.length, 4); assert.equal(players.filter((p) => p.bot !== null).length, 4 - ids.length);
    assert.notEqual(players[0].side, players[1].side && players[2].side ? 0 : 1);
  }
});

test("playing together puts both people on one side against two computers", () => {
  const w = world(["a", "b"], "together"); for (const p of w.people) p.lobby.setReady(true);
  assert.ok(w.run(3, () => w.people.every((p) => p.bout))); w.run(1);
  for (const p of w.people) assert.equal(p.bout.side, 0);
  assert.ok(w.run(600, () => w.people.every((p) => p.bout?.over))); assert.deepEqual(...w.people.map((p) => p.bout.m.score));
});

test("people wanting different kinds of match aren't put together", () => {
  const w = world(["a", "b"]); w.people[1].lobby.me.mode = "together";
  for (const p of w.people) p.lobby.setReady(true); w.run(8); assert.ok(w.people.every((p) => !p.bout));
});

test("a guest leaving a 2v2 is replaced by a computer, and the host leaving ends it", () => {
  const w = world(["a", "b", "c", "d"], "pairs"), [a, b, c, d] = w.people; for (const p of w.people) p.lobby.setReady(true);
  assert.ok(w.run(6, () => w.people.every((p) => p.bout))); w.run(5);
  b.close(); w.run(7);
  assert.deepEqual([a, c, d].map((p) => p.swaps), [["b"], ["b"], ["b"]]); assert.ok([a, c, d].every((p) => p.lobby.waiting === null && p.bout));
  c.lobby.leave(); w.run(2); assert.deepEqual([a, d].map((p) => p.swaps), [["b", "c"], ["b", "c"]]);
  a.close(); w.run(7); assert.deepEqual(d.ends, ["gone"]);
});

test("a malformed invitation is ignored", () => {
  const w = world(["a", "b"]), [a, b] = w.people; b.lobby.setReady(true); w.run(0.3);
  for (const i of [1, {}, { id: "x", seed: 1, p: "no" }, { id: "x", seed: 1, p: [["a", "A", "knell", 0, -1], ["b", "B", "constructor", 1, -1]] }, { id: "x", seed: 1, p: [["a", 1, "knell", 1, -1], ["b", null, "knell", 1, -1]] }, { id: "x", seed: 1, p: [null, null] }]) {
    b.room.take("a", JSON.stringify({ b: 6, s: 1, w: "duel", i })); w.run(0.1); assert.equal(b.bout, null);
  }
});

test("names are trimmed and stripped of control characters", () => {
  assert.equal(cleanName("  Sam\u202e\u0007  "), "Sam"); assert.equal(cleanName("x".repeat(50)).length, 16); assert.equal(cleanName(null), "");
});
