// Ties everything together: the practice yard, matches against people or the computer, and the screens around them.
import { createWorld, step, DT } from "../sim/world.js";
import { PLAYABLE, championOf } from "../sim/champions.js";
import { dummyBrain, brainFor, LEVELS } from "../sim/brains.js";
import { zoneAt } from "../match/rules.js";
import { Bout } from "../match/bout.js";
import { Lobby, cleanName, fillWithComputers, computerName, MODES } from "../net/lobby.js";
import { LocalRoom } from "../net/local-room.js";
import { openClaudeRoom } from "../platform/claude.js";
import { View } from "../render/view.js";
import { Hud } from "../ui/hud.js";
import { MatchScreen } from "../ui/match-screen.js";
import { LobbyPanel, fillChoosers } from "../ui/lobby-panel.js";
import { Settings } from "../ui/settings.js";
import { TEAM_COLOURS, setTeamColours } from "../render/toon.js";
import { best } from "../match/awards.js";
import { Sound } from "../audio/sound.js";
import { Controls } from "../input/controls.js";
import { Lessons, LESSONS } from "./lessons.js";

const BUILD = 7;
const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search), isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(`grudgeyard.${key}`)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(`grudgeyard.${key}`, JSON.stringify(value)); } catch { /* private windows can refuse */ } },
};

setTeamColours(store.get("colours", "usual"));
const view = new View($("game")), hud = new Hud(), sound = new Sound(), controls = new Controls($("game")), panel = new LobbyPanel();
fillChoosers();
const saved = store.get("fighter", "knell");
const game = {
  screen: "title", world: null, mode: "stand", walked: 0, lessons: null, frames: [], build: BUILD, view, speed: 1, bout: null, lobby: null, live: "connecting", me: "me",
  fighter: PLAYABLE.includes(saved) ? saved : "knell", name: cleanName(store.get("name", "")) || `Brawler ${10 + Math.floor(Math.random() * 90)}`, auto: null,
};
globalThis.grudgeyard = game; // handy in the console
const screen = new MatchScreen({ onPick: (n) => game.bout?.choose(n), sound });
const other = (fighter) => { const rest = PLAYABLE.filter((id) => id !== fighter); return rest[Math.floor(Math.random() * rest.length)]; };
const skill = () => LEVELS[$("level").value].skill;

// ---- practice ----

function newWorld() {
  const title = game.screen === "title", spar = title || game.mode === "spar";
  game.me = "me"; game.bout = null; view.crown = null;
  const star = PLAYABLE[Math.floor(Math.random() * PLAYABLE.length)];
  game.world = createWorld({ seed: Math.floor(Math.random() * 2 ** 31), fighters: [
    { id: "me", champion: title ? star : game.fighter, team: 0, x: -3.5, z: 0 },
    { id: "foe", champion: spar ? other(title ? star : game.fighter) : "dummy", team: 1, x: 3.5, z: 0 },
  ] });
  view.watch = title ? null : "me"; view.own = view.watch;
  view.load(game.world);
  if (!title) hud.setChampion(game.fighter);
}

function setMode(mode) {
  const changed = (mode === "spar") !== (game.mode === "spar");
  game.mode = mode; $("opponent").value = mode;
  if (changed) newWorld();
}

function practice() {
  game.screen = document.body.dataset.screen = "play"; controls.enabled = true; screen.stop(); $("notice").hidden = true; $("net").hidden = true;
  const key = game.fighter === "knell" ? "lesson" : `lesson.${game.fighter}`, done = store.get(key, 0);
  const throwAt = LESSONS[game.fighter].findIndex((l) => l.start === "throw"); game.mode = throwAt >= 0 && done >= throwAt ? "throw" : "stand"; $("opponent").value = game.mode;
  newWorld();
  game.walked = 0;
  game.lessons = new Lessons($("lesson"), game.fighter, done, { onStart: setMode, onDone: (n) => { store.set(key, n); sound.play("lesson"); } });
  game.lobby?.setReady(false);
}

function chooseFighter(fighter) {
  game.fighter = fighter; store.set("fighter", fighter);
  if (game.lobby) game.lobby.me.champion = fighter;
  for (const b of document.querySelectorAll("[data-fighter]")) b.setAttribute("aria-checked", String(b.dataset.fighter === fighter));
}

// ---- matches ----

function startMatch(bout) {
  game.bout = bout; game.me = `p${bout.me}`; game.world = bout.world;
  game.screen = document.body.dataset.screen = "match"; controls.enabled = true; controls.release(); game.lessons = null; $("lesson").hidden = true;
  view.crown = bout.crowned; view.watch = view.own = game.me; view.load(game.world);
  hud.setChampion(bout.players[bout.me].champion); screen.start(bout); touched.clear();
  $("again").disabled = false; $("again").textContent = "Rematch"; $("againNote").textContent = "";
  $("leave").textContent = "Leave match"; $("game").focus({ preventScroll: true });
}
/** With `last`, fight the same computers again. */
function playComputer(last = null) {
  game.lobby?.setReady(false);
  if (last) { const star = best(last); startMatch(new Bout({ id: "solo", me: 0, changesOn: $("changes").checked, seed: last.seed + 1, players: last.players.map((p, i) => ({ ...p, crown: i === star, ...(i === last.me ? { champion: game.fighter } : {}) })) })); return; }
  const seed = Math.floor(Math.random() * 2 ** 31), players = [{ name: game.name, champion: game.fighter, side: 0, bot: null }];
  if ($("mode").value === "duel") players.push({ name: computerName(seed), champion: other(game.fighter), side: 1, bot: skill() }); else fillWithComputers(players, seed, skill());
  startMatch(new Bout({ id: "solo", me: 0, players, changesOn: $("changes").checked, seed }));
}
function leaveMatch() { if (game.bout?.remote) game.lobby.leave(); practice(); }

const WHY = {
  left: (n) => `${n} left, so the match is over`, gone: (n) => `${n} left, so the match is over`, lost: (n) => `The connection to ${n} was lost, so the match is over`,
  hidden: (n) => `${n} was away too long, so the match is over`, replaced: () => "Your connection dropped, so a computer took your place", start: (n) => `The match with ${n} didn't start. Trying again`,
};
function matchEnded(reason, name) {
  practice();
  if (reason === "start") game.lobby.ready = true;
  say(WHY[reason](name), 5);
}
let noticeLeft = 0;
function say(text, seconds) { $("notice").textContent = text; $("notice").hidden = false; noticeLeft = seconds; }

async function connect() {
  let room = null;
  const slow = setTimeout(() => { game.live = "slow"; }, 8000);
  if (isLocal) { const n = (k) => Math.max(0, Number(query.get(k)) || 0); room = new LocalRoom({ name: "grudgeyard", delay: n("delay"), jitter: n("jitter"), loss: n("loss") }); }
  else room = await openClaudeRoom();
  clearTimeout(slow);
  if (!room) { game.live = "off"; return; }
  game.live = "live";
  game.lobby = new Lobby({ room, build: BUILD, onMatch: (bout) => { sound.play("joined"); startMatch(bout); }, onEnd: matchEnded, onSwap: (name) => say(`${name} left. A computer plays on for them`, 4) });
  Object.assign(game.lobby.me, { name: game.name, champion: game.fighter, changesOn: $("changes").checked, mode: $("mode").value, skill: skill() });
  game.lobby.setHidden(document.hidden);
  let known = new Set();
  setInterval(() => {
    if (game.lobby.closed) { game.live = "off"; return; }
    game.lobby.update();
    const here = new Set(game.lobby.people().map((p) => p.id));
    if (game.screen === "play" && [...here].some((id) => !known.has(id))) sound.play("joined");
    known = here;
  }, 1000 / 30);
}

// ---- input ----

function aimed(f) {
  if (game.auto !== null && brainFor(f)) return brainFor(f)(game.world, f, game.auto); // for automatic checks
  const aim = controls.pointer.seen ? view.stage.toGround(controls.pointer.x, controls.pointer.y) : null;
  return controls.take(aim ?? { x: f.x + Math.sin(f.face), z: f.z + Math.cos(f.face) });
}

function tick() {
  if (game.bout) {
    const events = game.bout.tick(aimed(game.bout.mine));
    react(events); // before a new round swaps the world
    if (game.world !== game.bout.world) { game.world = game.bout.world; view.load(game.world, { remember: true }); view.beforeStep(game.world); touched.clear(); }
    return;
  }
  const w = game.world, [me, foe] = w.fighters, title = game.screen === "title";
  const theirs = foe.champion === "dummy" ? dummyBrain(w, foe, game.mode) : brainFor(foe)(w, foe, title ? 0.7 : skill());
  const events = step(w, { me: title ? brainFor(me)(w, me, 0.7) : aimed(me), foe: theirs });
  react(events);
  if (!title) { game.walked += Math.hypot(me.vx, me.vz) * DT; game.lessons?.update(game, events, "me", DT); }
}

// ---- what happened, as pictures and sound ----

const NAMES = { slam: "slam", counter: "counter", bellCalled: "bellCalled", bellLands: "bellLands", fall: "fall", fireLit: "fireLit", fireBursts: "fireBursts", bellRung: "rung", slash: "slash", raised: "raised", crumbles: "crumbles", boxCalled: "boxCalled", boxLands: "boxLands" };
const CASTS = { brace: "brace", ringOut: "windup", smashOut: "windup", yank: "windup", longYank: "windup", wildfire: "windup", crossStitch: "windup", runThrough: "windup", ribbons: "windup", riposte: "brace", shove: "windup", landslide: "windup", boxedIn: "windup" };
const RELEASES = { toll: "swing", ringOut: "charge", smashOut: "charge", heave: "leap", flicker: "flicker", flare: "flare", nip: "nip", crossStitch: "dart", runThrough: "dart", slip: "flicker", barrow: "leap" };
const THROWS = { ember: "ember", hook: "hook", brick: "throw", stone: "stones", wave: "wave" };
const touched = new Map(); // hits we've shown but their computer hasn't confirmed yet

function react(events) {
  if (!events.length) return;
  view.handle(game.world, events);
  if (game.screen === "title") return;
  for (const e of events) {
    const at = { pan: (e.x ?? 0) / 13, near: 1 }, mine = e.id === game.me, hurt = mine ? "#ff8f7a" : null;
    if (e.type === "contact") { sound.play(e.launch ? "launch" : "hit", at); if (e.by === game.me) touched.set(e.id, [...(touched.get(e.id) ?? []), { at: performance.now(), x: e.x, z: e.z }]); }
    else if (e.type === "hit") {
      if (e.confirmed && (e.by !== game.me || touched.get(e.id)?.shift() !== undefined)) { /* already heard */ } else sound.play(e.launch ? "launch" : "hit", at);
      hud.number(e.x, e.z, e.damage, { size: e.launch ? 34 : 25, color: hurt ?? "#fff4e4" });
    }
    else if (e.type === "slam") { sound.play("slam", at); hud.number(e.x, e.z, e.damage, { size: 44, color: hurt ?? "#ffb52e", y: 2.6 }); }
    else if (e.type === "wall" && e.broke) sound.play("wallBreaks", at);
    else if (e.type === "climb") { const f = game.world.fighters.find((o) => o.id === e.id); sound.play("pit", at); hud.number(f.x, f.z, 20, { size: 36, color: hurt ?? "#ffb52e" }); }
    else if (e.type === "burn") hud.number(e.x, e.z, e.damage, { size: 20, color: hurt ?? "#ffb52e" });
    else if (e.type === "ko") { sound.play("ko", at); if (e.id === game.bout?.crowned) screen.toppled(e.id); }
    else if (e.type === "land") sound.play(e.radius ? "land" : "", at);
    else if (e.type === "cast") sound.play(CASTS[e.ability] ?? "", at);
    else if (e.type === "release") sound.play(RELEASES[e.ability] ?? "", at);
    else if (e.type === "thrown") sound.play(THROWS[e.look] ?? "throw", at);
    else if (e.type === "brickBreaks") sound.play("brick", { ...at, near: ["ember", "stone"].includes(e.look) ? 0.35 : 1 });
    else if (e.type === "notReady" && mine && !(game.lastNo > performance.now() - 400)) { game.lastNo = performance.now(); sound.play("no"); }
    else if (NAMES[e.type]) sound.play(NAMES[e.type], at);
  }
}
/** A hit that looked good here but that they dodged on their own screen. Say so, or it feels like a bug. */
function dodges() {
  for (const [id, list] of touched) while (list.length && performance.now() - list[0].at > 600) { const c = list.shift(), f = game.world.fighters.find((o) => o.id === id); if (f && !f.dead && !game.lobby?.waiting) hud.number(c.x, c.z, "Dodged", { size: 19, color: "#d9bfb4" }); }
}
view.onStep = (id) => { if (game.screen !== "title") sound.play("step", { near: id === game.me ? 1 : 0.5 }); };

// ---- the loop ----

let last = performance.now(), owed = 0, wasFull = false, statsIn = 0;
const PAUSED = { start: () => "Starting", quiet: (n) => `Waiting for ${n}'s connection`, hidden: (n) => `Paused. ${n} is looking at something else` };
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const waiting = game.bout?.remote ? game.lobby.waiting : null;
  if (waiting || (settings.open && !game.bout?.remote)) owed = 0; else owed += dt * game.speed; // speed is for slow-motion checks
  while (owed >= DT) { owed -= DT; view.beforeStep(game.world); tick(); }
  view.aside = game.screen === "play" && innerWidth > 760 ? 2.6 : 0;
  if (game.bout) { // once you're down, watch your teammate
    const { mine } = game.bout, ally = mine.dead && mine.respawn < 0.7 && game.world.fighters.find((f) => f.team === 0 && !f.dead);
    view.watch = ally ? ally.id : game.me;
  }
  if (game.bout) view.match?.update(game.bout.m, zoneAt(game.bout.m, game.world.yard.bell), game.bout.side, dt, now / 1000);
  view.draw(game.world, owed / DT, dt * game.speed);
  view.stage.watchSpeed(dt);
  if (game.screen !== "title") {
    const me = game.world.fighters.find((f) => f.id === game.me), abilities = championOf(me).abilities;
    if (hud.update(me, dt).some((id) => abilities[id].cooldown > 1 && !abilities[id].cost)) sound.play("ready");
    if (me.energy >= 100 && !wasFull) sound.play("full");
    wasFull = me.energy >= 100;
    if (game.bout) { screen.update(dt); dodges(); if (game.bout.over) $("leave").textContent = "Back to practice"; }
    if (waiting) { $("notice").textContent = PAUSED[waiting](game.lobby.waitingFor); $("notice").hidden = false; noticeLeft = 0.01; }
    else if (noticeLeft > 0 && (noticeLeft -= dt) <= 0) $("notice").hidden = true;
    if (game.bout?.over && game.bout.remote) { const { waiting: slow, asked } = game.lobby.rematchers(); $("againNote").textContent = game.bout.again ? `Waiting for ${slow.join(" and ")}` : asked.length ? `${asked.join(" and ")} ${asked.length > 1 ? "want" : "wants"} a rematch` : ""; }
  }
  hud.draw(game.world, view, dt, game.screen !== "title", game.bout?.players.length > 2 ? game.bout.players.map((p) => p.name) : null);
  game.frames.push(dt * 1000); if (game.frames.length > 240) game.frames.shift();
  if ((statsIn -= dt) <= 0) { statsIn = 0.4; stats(); if (game.screen === "play") panel.draw({ state: game.live, people: game.lobby?.people(), ready: game.lobby?.ready, mode: $("mode").value, startsIn: game.lobby?.startsIn }); }
}

function stats() {
  const sorted = [...game.frames].sort((a, b) => a - b), fps = 1000 / (sorted.reduce((a, b) => a + b, 0) / sorted.length), link = game.bout?.remote ? game.lobby.latency() : null;
  $("net").hidden = !link;
  if (link) { $("net").textContent = link.recent === null ? "Measuring" : `${Math.round(link.median)} ms there and back, ${Math.round(fps)} fps`; $("net").classList.toggle("slow", link.median > 220 || fps < 45); }
  if ($("stats").hidden) return;
  const info = view.stage.renderer.info.render, b = game.bout;
  $("stats").textContent = [`build ${BUILD}`, `${fps.toFixed(0)} fps, slowest 1% ${sorted[Math.floor(sorted.length * 0.99)]?.toFixed(1)} ms`, `${info.calls} draws, ${(info.triangles / 1000).toFixed(0)}k triangles`,
    ...(link ? [`round trip ${Math.round(link.median)} ms, slowest 5% ${Math.round(link.p95)} ms`, `longest gap ${Math.round(link.longestGap)} ms, ${link.rate.toFixed(1)} updates a second`, `${b.out.waiting} events waiting, ${b.host ? "host" : "guest"}`] : [])].join("\n");
}

function resize() { view.stage.resize(); hud.resize(view.stage); }
new ResizeObserver(resize).observe($("game"));

$("enter").addEventListener("click", () => { sound.start(); sound.setVolume($("volume").value / 100); practice(); $("game").focus({ preventScroll: true }); });
$("opponent").addEventListener("change", (e) => { setMode(e.target.value); $("game").focus(); });
$("rebuild").addEventListener("click", () => { newWorld(); $("game").focus(); });
$("solo").addEventListener("click", () => playComputer());
$("ready").addEventListener("click", () => { game.lobby.setReady(!game.lobby.ready); statsIn = 0; $("game").focus({ preventScroll: true }); });
$("leave").addEventListener("click", leaveMatch); $("back").addEventListener("click", leaveMatch);
$("again").addEventListener("click", () => {
  if (!game.bout.remote) { playComputer(game.bout); return; }
  game.lobby.again(); $("again").disabled = true;
});
for (const b of document.querySelectorAll("[data-fighter]")) b.addEventListener("click", () => {
  if (b.dataset.fighter === game.fighter || (game.bout?.again && game.bout.remote)) return;
  chooseFighter(b.dataset.fighter); if (game.screen === "play") { const ready = game.lobby?.ready; practice(); if (ready) game.lobby.setReady(true); }
});
$("name").value = game.name;
$("name").addEventListener("input", (e) => { game.name = cleanName(e.target.value) || "Someone"; store.set("name", game.name); if (game.lobby) game.lobby.me.name = game.name; });
$("name").addEventListener("keydown", (e) => { if (e.key === "Enter") $("game").focus(); });
$("level").value = store.get("level", "easy"); if (!LEVELS[$("level").value]) $("level").value = "easy";
$("level").addEventListener("change", (e) => { store.set("level", e.target.value); if (game.lobby) game.lobby.me.skill = skill(); $("game").focus(); });
$("mode").value = store.get("mode", "duel"); if (!MODES[$("mode").value]) $("mode").value = "duel";
$("mode").addEventListener("change", (e) => { store.set("mode", e.target.value); if (game.lobby) { const { ready } = game.lobby; game.lobby.setReady(false); game.lobby.me.mode = e.target.value; game.lobby.setReady(ready); } $("game").focus(); });
$("changes").checked = store.get("changes", true);
$("changes").addEventListener("change", (e) => { store.set("changes", e.target.checked); if (game.lobby) game.lobby.me.changesOn = e.target.checked; $("game").focus(); });
$("volume").value = store.get("volume", 70);
$("volume").addEventListener("input", (e) => { sound.setVolume(e.target.value / 100); store.set("volume", Number(e.target.value)); });
$("shake").value = store.get("shake", matchMedia("(prefers-reduced-motion: reduce)").matches ? 20 : 100);
const shake = () => { view.stage.shakeScale = $("shake").value / 100; }; shake();
$("shake").addEventListener("input", () => { shake(); store.set("shake", Number($("shake").value)); });
$("colours").replaceChildren(...Object.entries(TEAM_COLOURS).map(([id, set]) => new Option(set.name, id)));
$("colours").value = store.get("colours", "usual"); if (!$("colours").value) $("colours").value = "usual";
$("colours").addEventListener("change", (e) => { store.set("colours", e.target.value); setTeamColours(e.target.value); view.repaint(); });
const settings = new Settings({ store,
  onKeys: () => { hud.setChampion(hud.champion, true); game.lessons?.refresh(); },
  onOpen: () => { controls.release(); controls.enabled = false; }, onClose: () => { controls.enabled = game.screen !== "title"; $("game").focus({ preventScroll: true }); } });
// After a mouse click on any button, give the keys back to the game. Otherwise Space presses the button again instead of dodging.
// People moving through the page by keyboard (detail is 0) keep their place.
addEventListener("click", (e) => { if (e.detail > 0 && e.target.closest?.("button") && !settings.open && game.screen !== "title") $("game").focus({ preventScroll: true }); });
addEventListener("keydown", (e) => { if (e.code === "Backquote" && e.target.tagName !== "INPUT") $("stats").hidden = !$("stats").hidden; });
document.addEventListener("visibilitychange", () => game.lobby?.setHidden(document.hidden));

chooseFighter(game.fighter); newWorld(); resize();
$("loading").hidden = true;
if (matchMedia("(hover: none) and (pointer: coarse)").matches) $("touch").hidden = false;
else { $("enter").hidden = false; connect(); }
requestAnimationFrame(frame);
