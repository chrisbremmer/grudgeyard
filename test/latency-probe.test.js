import test from "node:test";
import assert from "node:assert/strict";
import { LatencyProbe } from "../src/net/latency-probe.js";

/** Runs two probes with different clocks over a perfect link with a fixed one-way delay. */
function simulate({ oneWay, steps = 900, each = () => {} }) {
  let time = 0;
  const a = new LatencyProbe({ now: () => time });
  const b = new LatencyProbe({ now: () => time + 987654 });
  const queue = [];
  for (let step = 0; step < steps; step += 1) {
    const until = (step + 1) * 33;
    each({ step, a, b });
    queue.push([time + oneWay, b, "a", a.outgoing(), "b"], [time + oneWay, a, "b", b.outgoing(), "a"]);
    while (queue.length && queue[0][0] <= until) {
      const [at, probe, from, message, me] = queue.shift();
      time = Math.max(time, at);
      probe.receive(from, message, me);
    }
    time = until;
  }
  return { a, b };
}

test("round trip includes both directions and the wait to reply, whatever the clocks say", () => {
  const { a, b } = simulate({ oneWay: 40 });
  for (const summary of [a.summary("b"), b.summary("a")]) {
    assert.ok(summary.median >= 80 && summary.median <= 80 + 34, `median ${summary.median}`);
    assert.ok(summary.samples > 800);
    assert.ok(Math.abs(summary.rate - 1000 / 33) < 1);
    assert.equal(summary.verdict, "go");
  }
});

test("a slow link is not a go", () => {
  assert.equal(simulate({ oneWay: 115 }).a.summary("b").verdict, "adapt");
  assert.equal(simulate({ oneWay: 260 }).a.summary("b").verdict, "stop");
});

test("a hidden page does not count as a stall", () => {
  let time = 0;
  const probe = new LatencyProbe({ now: () => time });
  const say = (seq, hidden = 0, pauses = 0) => probe.receive("b", { q: [seq, time], e: {}, h: [hidden, pauses] }, "a");
  for (let seq = 1; seq < 50; seq += 1) { time += 33; say(seq); }
  time += 33; say(50, 1, 1);
  time += 5000; say(51, 0, 1);
  for (let seq = 52; seq < 120; seq += 1) { time += 33; say(seq, 0, 1); }
  assert.equal(probe.summary("b").stalls, 0);
  assert.ok(probe.summary("b").longestGap < 100);
});

test("a page hidden and shown before it could say so does not count as a stall", () => {
  let time = 0;
  const probe = new LatencyProbe({ now: () => time });
  const say = (seq, pauses) => probe.receive("b", { q: [seq, time], e: {}, h: [0, pauses] }, "a");
  for (let seq = 1; seq < 50; seq += 1) { time += 33; say(seq, 0); }
  time += 2000; say(50, 1);
  for (let seq = 51; seq < 120; seq += 1) { time += 33; say(seq, 1); }
  assert.equal(probe.summary("b").stalls, 0);
  assert.ok(probe.summary("b").longestGap < 100);
});

test("updates sent and received are counted separately", () => {
  let time = 0;
  const probe = new LatencyProbe({ now: () => time });
  for (let seq = 1; seq <= 301; seq += 3) { probe.receive("b", { q: [seq, time], e: {}, h: [0, 0] }, "a"); time += 100; }
  const { rate, sentRate } = probe.summary("b");
  assert.equal(rate, 10);
  assert.equal(sentRate, 30);
});

test("small and large messages are measured apart", () => {
  let time = 0;
  const probe = new LatencyProbe({ now: () => time });
  for (let seq = 1; seq <= 400; seq += 1) {
    const large = Math.floor(time / 2000) % 2;
    probe.receive("b", { q: [seq, time], e: {}, h: [0, 0], z: large }, "a");
    time += large ? 100 : 40;
  }
  const { small, large } = probe.summary("b").sizes;
  assert.ok(Math.abs(small.rate - 25) < 0.5, `small ${small.rate}`);
  assert.ok(Math.abs(large.rate - 10) < 0.5, `large ${large.rate}`);
});

test("a visible pause counts as a stall", () => {
  let time = 0;
  const probe = new LatencyProbe({ now: () => time });
  for (const at of [0, 33, 66, 900, 933]) { time = at; probe.receive("b", { q: [at + 1, at], e: {}, h: [0, 0] }, "a"); }
  assert.equal(probe.summary("b").stalls, 1);
  assert.equal(probe.summary("b").longestGap, 834);
});

test("malformed, stale and forged messages are ignored", () => {
  const probe = new LatencyProbe({ now: () => 1000 });
  for (const bad of [null, {}, { q: "x" }, { q: [NaN, 1] }, { q: [1] }]) probe.receive("b", bad, "a");
  assert.equal(probe.summary("b"), null);
  probe.outgoing();
  probe.receive("b", { q: [5, 0], e: { a: [999, 0, 0] } }, "a");
  probe.receive("b", { q: [4, 0], e: { a: [1, 0, 0] } }, "a");
  probe.receive("b", { q: [6, 0], e: { a: ["1", 0, 0] } }, "a");
  assert.equal(probe.summary("b").samples, 0);
});

test("reset clears results but keeps the link", () => {
  const { a } = simulate({ oneWay: 40 });
  a.reset();
  assert.equal(a.summary("b").samples, 0);
  assert.equal(a.summary("b").stalls, 0);
});
