import test from "node:test";
import assert from "node:assert/strict";
import { quantile, verdict, worstVerdict } from "../src/net/stats.js";

const link = (over) => ({ samples: 1000, seconds: 60, median: 100, p95: 150, stalls: 0, ...over });

test("quantile uses nearest rank and does not reorder its input", () => {
  const values = [30, 10, 20, 40];
  assert.equal(quantile(values, 0.5), 20);
  assert.equal(quantile(values, 0.95), 40);
  assert.deepEqual(values, [30, 10, 20, 40]);
  assert.equal(quantile([], 0.5), null);
});

test("verdict follows the latency targets", () => {
  assert.equal(verdict(link({ median: 150, p95: 220 })), "go");
  assert.equal(verdict(link({ median: 151 })), "adapt");
  assert.equal(verdict(link({ p95: 221 })), "adapt");
  assert.equal(verdict(link({ median: 301 })), "stop");
  assert.equal(verdict(link({ p95: 401 })), "stop");
});

test("verdict waits for enough data", () => {
  assert.equal(verdict(link({ samples: 199 })), null);
  assert.equal(verdict(link({ seconds: 19 })), null);
});

test("repeated stalls fail a fast link, but one does not", () => {
  assert.equal(verdict(link({ stalls: 1 })), "go");
  assert.equal(verdict(link({ stalls: 2 })), "stop");
  assert.equal(verdict(link({ stalls: 2, seconds: 300 })), "go");
});

test("the weakest link decides", () => {
  assert.equal(worstVerdict(["go", "adapt", "go"]), "adapt");
  assert.equal(worstVerdict(["go", null]), null);
  assert.equal(worstVerdict([]), null);
});
