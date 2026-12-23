import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { LocalRoom } from "../src/net/local-room.js";
import { LatencyProbe } from "../src/net/latency-probe.js";

let count = 0;
/** Two connected rooms, closed when the test ends. An open channel would keep the process alive. */
function pair(t, options = {}) {
  const name = `test-${process.pid}-${count += 1}`;
  const rooms = [new LocalRoom({ name, ...options }), new LocalRoom({ name, ...options })];
  t.after(() => rooms.forEach((room) => room.close()));
  return rooms;
}
/** Waits for a condition, but for less than the 1 s keepalive, which would hide a lost message. */
async function until(condition) {
  const end = performance.now() + 800;
  while (!condition() && performance.now() < end) await wait(5);
}
const other = (room) => room.peers().find((peer) => !peer.sameTab);

test("peers find each other, share presence and notice a leaver", async (t) => {
  const [a, b] = pair(t);
  let left = 0, joined = 0;
  a.onPeers((change) => { left += change.left.length; joined += change.joined.filter((peer) => !peer.sameTab).length; });
  await b.presence({ x: 1, y: 2 });
  await b.presence({ x: 3, y: null });
  await until(() => other(a)?.presence.x === 3);
  assert.deepEqual(other(a).presence, { x: 3 });
  assert.equal(a.peers().length, 2);
  await until(() => joined === 1); // someone who leaves before being announced is rightly never reported
  assert.equal(joined, 1);
  b.close();
  await until(() => left === 1);
  assert.equal(left, 1);
  assert.equal(a.peers().length, 1);
});

test("presence is limited to about 30 sends a second, and the latest value wins", async (t) => {
  const [a, b] = pair(t);
  await wait(50);
  let updates = 0;
  a.onPeers((change) => { updates += change.updated.filter((peer) => !peer.sameTab).length; });
  const end = performance.now() + 1000;
  let n = 0;
  while (performance.now() < end) { await b.presence({ n: (n += 1) }); await wait(4); }
  await wait(100);
  assert.ok(updates <= 34, `${updates} updates`);
  assert.ok(updates >= 15, `${updates} updates`);
  assert.equal(other(a).presence.n, n);
});

test("presence over 4 KiB is refused and not applied", async (t) => {
  const [a, b] = pair(t);
  await a.presence({ ok: 1 });
  await assert.rejects(a.presence({ big: "x".repeat(4096) }), { code: "invalid_argument" });
  assert.deepEqual(a.peers().find((peer) => peer.sameTab).presence, { ok: 1 });
});

test("a newcomer is seen before setting any presence", async (t) => {
  const [a, b] = pair(t);
  await until(() => a.peers().length === 2 && b.peers().length === 2);
  assert.deepEqual([a.peers().length, b.peers().length], [2, 2]);
});

test("named rooms do not leak into the lobby", async (t) => {
  const [a, b] = pair(t);
  const [ra, rb] = [await a.join("match-1"), await b.join("match-1")];
  await rb.presence({ secret: 1 });
  await until(() => other(ra)?.presence.secret === 1 && other(a));
  assert.equal(other(ra).presence.secret, 1);
  assert.equal(other(a).presence.secret, undefined);
});

test("the probe reports the simulated delay end to end", async (t) => {
  const rooms = pair(t, { delay: 60, jitter: 10, loss: 5 });
  const probes = rooms.map((room) => {
    const probe = new LatencyProbe();
    room.onPeers(({ peers }) => { for (const peer of peers) if (!peer.sameTab) probe.receive(peer.peer, peer.presence, room.peer); });
    return probe;
  });
  const timer = setInterval(() => rooms.forEach((room, i) => room.presence(probes[i].outgoing())), 33);
  await wait(3000);
  clearInterval(timer);
  const { median, samples } = probes[0].summary(rooms[1].peer);
  assert.ok(samples > 40, `${samples} samples`);
  assert.ok(median >= 115 && median <= 260, `median ${median}`);
});
