import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The other tests never load the screen, sound and drawing code, so a typo there would only show up in a browser.
test("every source file parses", async () => {
  const src = fileURLToPath(new URL("../src/", import.meta.url));
  const files = readdirSync(src, { recursive: true }).filter((f) => f.endsWith(".js"));
  assert.ok(files.length > 25);
  const bad = await Promise.all(files.map((f) => new Promise((done) => execFile(process.execPath, ["--check", src + f], (err, _, text) => done(err ? `${f}: ${text}` : null)))));
  assert.deepEqual(bad.filter(Boolean), []);
});
