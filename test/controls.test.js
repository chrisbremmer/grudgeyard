import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, rebind } from "../src/input/controls.js";

test("changing keys swaps clashes, so every action always has a key and no key does two things", () => {
  const keys = structuredClone(DEFAULTS), codes = ["KeyQ", "KeyW", "Space", "Mouse0", "KeyP", "ArrowUp", "KeyE", "ShiftLeft"];
  let n = 7;
  for (let i = 0; i < 400; i++) {
    n = n * 48271 % 2147483647; const actions = Object.keys(keys), action = actions[n % actions.length], code = codes[(n >> 5) % codes.length];
    rebind(action, code, keys);
    assert.equal(keys[action][0], code);
    const all = Object.values(keys).flat();
    assert.ok(Object.values(keys).every((k) => k.length && k[0])); assert.equal(new Set(all).size, all.length);
  }
});
