// The practice yard: one fighter against a dummy or a computer-controlled Knell.
import { createWorld, step, DT } from "../sim/world.js";
import { dummyBrain, knellBrain } from "../sim/brains.js";
import { View } from "../render/view.js";
import { Hud } from "../ui/hud.js";
import { Sound } from "../audio/sound.js";
import { Controls } from "../input/controls.js";
import { Lessons } from "./lessons.js";

const BUILD = 5;
const $ = (id) => document.getElementById(id);
const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(`grudgeyard.${key}`)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(`grudgeyard.${key}`, JSON.stringify(value)); } catch { /* private windows can refuse */ } },
};

const view = new View($("game")), hud = new Hud(), sound = new Sound(), controls = new Controls($("game"));
const game = { screen: "title", world: null, mode: "stand", walked: 0, lessons: null, frames: [], build: BUILD, view, speed: 1 };
globalThis.grudgeyard = game; // handy in the console

function newWorld() {
  const spar = game.screen === "title" || game.mode === "spar";
  game.world = createWorld({ seed: Math.floor(Math.random() * 2 ** 31), fighters: [
    { id: "me", champion: "knell", team: 0, x: -3.5, z: 0 },
    { id: "foe", champion: spar ? "knell" : "dummy", team: 1, x: 3.5, z: 0 },
  ] });
  view.watch = game.screen === "title" ? null : "me";
  view.load(game.world);
}

function setMode(mode) {
  const changed = (mode === "spar") !== (game.mode === "spar");
  game.mode = mode; $("opponent").value = mode;
  if (changed) newWorld();
}

function inputs() {
  const w = game.world, [me, foe] = w.fighters;
  const theirs = foe.champion === "dummy" ? dummyBrain(w, foe, game.mode) : knellBrain(w, foe, game.screen === "title" ? 0.7 : 0.35);
  if (game.screen === "title") return { me: knellBrain(w, me, 0.7), foe: theirs };
  const aim = controls.pointer.seen ? view.stage.toGround(controls.pointer.x, controls.pointer.y) : null;
  return { me: controls.take(aim ?? { x: me.x + 1, z: me.z }), foe: theirs };
}

const NAMES = { slam: "slam", counter: "counter", land: "land", bellCalled: "bellCalled", bellLands: "bellLands", fall: "fall", thrown: "throw", brickBreaks: "brick" };
function react(events) {
  if (!events.length) return;
  view.handle(game.world, events);
  const playing = game.screen === "play";
  for (const e of events) {
    const at = { pan: (e.x ?? 0) / 13, near: playing ? 1 : 0 };
    if (!playing) continue;
    if (e.type === "hit") { sound.play(e.launch ? "launch" : "hit", at); hud.number(e.x, e.z, e.damage, { size: e.launch ? 34 : 25, color: e.id === "me" ? "#ff8f7a" : "#fff4e4" }); }
    else if (e.type === "slam") { sound.play("slam", at); hud.number(e.x, e.z, e.damage, { size: 44, color: e.id === "me" ? "#ff8f7a" : "#ffb52e", y: 2.6 }); }
    else if (e.type === "wall" && e.broke) sound.play("wallBreaks", at);
    else if (e.type === "climb") { const f = game.world.fighters.find((o) => o.id === e.id); sound.play("pit", at); hud.number(f.x, f.z, 20, { size: 36, color: e.id === "me" ? "#ff8f7a" : "#ffb52e" }); }
    else if (e.type === "ko") sound.play("ko", at);
    else if (e.type === "cast") {
      const id = e.ability; sound.play(id === "brace" ? "brace" : id === "ringOut" || id === "smashOut" ? "windup" : "", at);
    } else if (e.type === "release") sound.play({ toll: "swing", ringOut: "charge", smashOut: "charge", heave: "leap" }[e.ability] ?? "", at);
    else if (e.type === "notReady" && e.id === "me" && !(game.lastNo > game.world.time - 0.4)) { game.lastNo = game.world.time; sound.play("no"); }
    else if (NAMES[e.type]) sound.play(NAMES[e.type], at);
  }
}
view.onStep = (id) => { if (game.screen === "play") sound.play("step", { near: id === "me" ? 1 : 0.5 }); };

let last = performance.now(), owed = 0, wasFull = false;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now; owed += dt * game.speed; // speed is for slow-motion checks
  while (owed >= DT) {
    owed -= DT;
    view.beforeStep(game.world);
    const events = step(game.world, inputs());
    react(events);
    if (game.screen === "play") { const me = game.world.fighters[0]; game.walked += Math.hypot(me.vx, me.vz) * DT; game.lessons?.update(game, events, "me", DT); }
  }
  view.draw(game.world, owed / DT, dt * game.speed);
  view.stage.watchSpeed(dt);
  if (game.screen === "play") {
    const me = game.world.fighters[0];
    if (hud.update(me, dt).some((id) => id !== "toll" && id !== "lastCall" && id !== "smashOut")) sound.play("ready");
    if (me.energy >= 100 && !wasFull) sound.play("full");
    wasFull = me.energy >= 100;
  }
  hud.draw(game.world, view, dt, game.screen === "play");
  game.frames.push(dt * 1000); if (game.frames.length > 120) game.frames.shift();
  if (!$("stats").hidden && game.world.tick % 15 === 0) {
    const sorted = [...game.frames].sort((a, b) => a - b), info = view.stage.renderer.info.render;
    $("stats").textContent = `build ${BUILD}\n${(1000 / (sorted.reduce((a, b) => a + b, 0) / sorted.length)).toFixed(0)} fps, slowest 1% ${sorted.at(-2)?.toFixed(1)} ms\n${info.calls} draws, ${(info.triangles / 1000).toFixed(0)}k triangles`;
  }
}

function resize() { view.stage.resize(); hud.resize(view.stage); }
new ResizeObserver(resize).observe($("game"));

$("enter").addEventListener("click", () => {
  sound.start(); sound.setVolume($("volume").value / 100);
  game.screen = document.body.dataset.screen = "play"; controls.enabled = true;
  const done = store.get("lesson", 0);
  game.mode = done >= 5 ? "throw" : "stand"; $("opponent").value = game.mode;
  newWorld();
  game.lessons = new Lessons($("lesson"), done, { onStart: setMode, onDone: (n) => { store.set("lesson", n); sound.play("lesson"); } });
  $("game").focus({ preventScroll: true });
});
$("opponent").addEventListener("change", (e) => { setMode(e.target.value); $("game").focus(); });
$("rebuild").addEventListener("click", () => { newWorld(); $("game").focus(); });
$("volume").value = store.get("volume", 70);
$("volume").addEventListener("input", (e) => { sound.setVolume(e.target.value / 100); store.set("volume", Number(e.target.value)); });
$("volume").addEventListener("change", () => $("game").focus());
addEventListener("keydown", (e) => { if (e.code === "Backquote") $("stats").hidden = !$("stats").hidden; });
if (matchMedia("(prefers-reduced-motion: reduce)").matches) view.stage.shakeScale = 0.25;

newWorld(); resize();
$("loading").hidden = true;
if (matchMedia("(hover: none) and (pointer: coarse)").matches) $("touch").hidden = false;
else $("enter").hidden = false;
requestAnimationFrame(frame);
