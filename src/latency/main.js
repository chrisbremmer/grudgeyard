import { openClaudeRoom } from "../platform/claude.js";
import { LocalRoom } from "../net/local-room.js";
import { LatencyProbe } from "../net/latency-probe.js";
import { quantile, worstVerdict } from "../net/stats.js";
import { ArenaView, colorOf } from "./arena-view.js";

const BUILD = 4;
const RUN_SECONDS = 120;
const SIZE_PHASE_MS = 10000;
const SLOW_FPS = 45;
const EVENT_PINGS = 20;
const SEND_MS = 1000 / 30;
// About the size of a busy 3v3 update, so the test carries what the game will.
const PADDING = "0123456789abcdef".repeat(128);

const $ = (id) => document.getElementById(id);
const ms = (value) => (value === null ? "–" : `${Math.round(value)} ms`);
const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
const view = new ArenaView($("arena"));
const probe = new LatencyProbe();
const rows = new Map();
const checks = { "Private match rooms": "not checked", "Instant events": "not checked" };
const last = new Map();
let room = null;
let myPeer = null;
let order = [];
let ended = false;
let fps = 0;
let lastFrame = 0;
const openedAt = performance.now();

function openLocalRoom() {
  const query = new URLSearchParams(location.search);
  const number = (key) => Math.max(0, Number(query.get(key)) || 0);
  return new LocalRoom({ name: "grudgeyard-latency", delay: number("delay"), jitter: number("jitter"), loss: number("loss") });
}

function say(state, headline, detail) {
  $("result").dataset.state = state;
  if ($("headline").textContent !== headline) $("headline").textContent = headline;
  if ($("detail").textContent !== detail) $("detail").textContent = detail;
}

const COPY = {
  go: ["Fast enough", "The combat can be as quick as planned."],
  adapt: ["Playable, with slower attacks", "Attacks need longer wind-ups so everyone has time to react."],
  stop: ["Too slow for this combat", "The network plan needs a rethink before online play gets built."],
};

/** A hidden copy of my own page, such as one an app keeps in the background, must not hold up the test. */
const isBackgroundCopy = (peer) => peer.isMe && !peer.sameTab && peer.presence.h?.[0] === 1;

function others() { return room ? room.peers().filter((peer) => !peer.sameTab && peer.kind === "viewer" && !isBackgroundCopy(peer)) : []; }

function links() {
  return others().map((peer) => ({ peer, summary: probe.summary(peer.peer) })).filter((link) => link.summary);
}

/** Other people's links decide the result. My own devices only count when nobody else is here. */
const real = (active) => active.filter((link) => !link.peer.isMe);

function unavailable() {
  ended = true;
  say("stop", "Live play isn't available", "Sign in to Claude and open this page from an invitation. A public link can't join live play.");
}

function renderRow({ peer, summary }) {
  let row = rows.get(peer.peer);
  if (!row) {
    const element = document.createElement("article");
    element.className = "player";
    element.innerHTML = "<h3><i></i><span></span><small></small></h3><dl><div><dt>Typical</dt><dd></dd></div><div><dt>Slowest 5%</dt><dd></dd></div><div><dt>Longest gap</dt><dd></dd></div></dl>";
    row = { element, dot: element.querySelector("i"), name: element.querySelector("span"), note: element.querySelector("small"), values: [...element.querySelectorAll("dd")] };
    rows.set(peer.peer, row);
    $("players").append(element);
  }
  row.dot.style.background = colorOf(peer.peer, order);
  row.name.textContent = peer.isMe ? "Your other window" : `Player ${order.indexOf(peer.peer) + 1}`;
  row.note.textContent = summary.paused ? "Paused" : `${Math.round(summary.rate)} updates a second`;
  [summary.median, summary.p95, summary.longestGap].forEach((value, i) => { row.values[i].textContent = ms(value); });
}

function render() {
  if (ended || !room) return;
  const active = links();
  for (const [peer, row] of rows) if (!active.some((link) => link.peer.peer === peer)) { row.element.remove(); rows.delete(peer); }
  active.forEach(renderRow);
  $("copy").disabled = !active.some((link) => link.summary.samples > 0);
  $("progress").hidden = !active.length;
  if (!room.connected()) return say("wait", "Connecting", "Finding the other players.");
  if (document.hidden) return say("wait", "Paused", "Every window needs to be visible for the test to run.");
  if (!active.length && room.peers().some(isBackgroundCopy)) return say("wait", "Waiting for a second window", "Another copy of this page is open, but hidden. Bring it into view, or open the page in a new window. The test starts by itself.");
  if (!active.length) return say("wait", "Waiting for someone to join", "Open this page on another computer. The test starts by itself.");
  const counted = real(active).length ? real(active) : active;
  $("slow").hidden = !(performance.now() - openedAt > 5000 && fps < SLOW_FPS);
  const seconds = Math.min(...counted.map((link) => link.summary.seconds));
  $("progress").firstElementChild.style.width = `${Math.min(100, (seconds / RUN_SECONDS) * 100)}%`;
  const paused = counted.some((link) => link.summary.paused);
  const level = worstVerdict(counted.map((link) => link.summary.verdict));
  const left = Math.max(0, Math.ceil(RUN_SECONDS - seconds));
  const time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  if (paused) return say("wait", "Paused", "Every window needs to be visible for the test to run.");
  if (!level) return say("wait", "Testing", `Move around while it runs. ${time} left.`);
  const [headline, advice] = COPY[level];
  const detail = real(active).length ? advice : `${advice} This is between your own devices, so a friend's connection may differ.`;
  say(level, headline, left ? `${detail} Keep going for a reliable result, ${time} left.` : `${detail} Test finished, so copy the results.`);
}

function report() {
  const browser = /Edg\//.test(navigator.userAgent) ? "Edge" : /Firefox\//.test(navigator.userAgent) ? "Firefox" : /Chrome\//.test(navigator.userAgent) ? "Chrome" : /Safari\//.test(navigator.userAgent) ? "Safari" : "Other";
  const lines = [`Grudgeyard latency test, build ${BUILD}`, `Network: ${isLocal ? `local simulation ${location.search || "(no delay)"}` : "Claude artifact"}`, `Browser: ${browser}`, `This page: ${Math.round(fps)} frames a second`, `Joined as guest: ${room.peers().find((peer) => peer.sameTab)?.guest ? "yes" : "no"}`];
  for (const [name, value] of Object.entries(checks)) lines.push(`${name}: ${value}`);
  for (const { peer, summary: s } of links()) {
    lines.push("", peer.isMe ? "To my own other window or device" : `To player ${order.indexOf(peer.peer) + 1}${peer.guest ? " (guest)" : ""}`,
      `Result: ${s.verdict ?? "not enough data"}`, `Round trip: median ${ms(s.median)}, p95 ${ms(s.p95)}, p99 ${ms(s.p99)}`,
      `Longest gap: ${ms(s.longestGap)}, gaps over 500 ms: ${s.stalls}`, `Updates per second: ${s.sentRate.toFixed(1)} sent, ${s.rate.toFixed(1)} received`,
      ...Object.entries(s.sizes).map(([name, size]) => `${name === "small" ? "Small" : "Large"} messages: ${size.rate.toFixed(1)} received per second, median round trip ${ms(size.median)}`), `Samples: ${s.samples} over ${Math.round(s.seconds)} s`);
  }
  return lines.join("\n");
}

/** The game would like private rooms and events, but guests may be refused, so find out. */
async function checkExtras() {
  try {
    const side = await room.join("latency-check");
    checks["Private match rooms"] = "work";
    await side.leave();
  } catch (error) { checks["Private match rooms"] = `refused (${error?.code ?? "unknown"})`; }
  const times = [];
  room.on("ping", (message) => {
    if (!message.sameTab || !Number.isFinite(message.data?.t)) return;
    times.push(performance.now() - message.data.t);
    checks["Instant events"] = `work, median ${ms(quantile(times, 0.5))} to the relay and back over ${times.length} tries`;
  });
  for (let i = 0; i < EVENT_PINGS; i += 1) {
    try { await room.emit("ping", { t: performance.now() }); }
    catch (error) { checks["Instant events"] = `refused (${error?.code ?? "unknown"})`; return; }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (!times.length) checks["Instant events"] = "sent, but never came back";
}

function start(opened) {
  room = opened;
  let checked = false;
  room.onPeers(({ peers, left }) => {
    const now = performance.now();
    myPeer = peers.find((peer) => peer.sameTab)?.peer ?? myPeer;
    order = peers.map((peer) => peer.peer).sort();
    for (const peer of left) { probe.forget(peer.peer); view.forget(peer.peer); last.delete(peer.peer); }
    for (const peer of peers) {
      if (peer.sameTab || peer.kind !== "viewer") continue;
      if (peer.presence === last.get(peer.peer)) continue;
      last.set(peer.peer, peer.presence);
      probe.receive(peer.peer, peer.presence, myPeer);
      if (isBackgroundCopy(peer)) view.forget(peer.peer);
      else view.remote(peer.peer, peer.presence.p, now);
    }
  }, () => unavailable());
  setInterval(() => {
    if (ended) return;
    // Everyone switches together, going by the clock.
    const large = Math.floor(Date.now() / SIZE_PHASE_MS) % 2 === 1;
    room.presence({ b: BUILD, ...probe.outgoing(), p: [Math.round(view.me.x), Math.round(view.me.y)], z: large ? 1 : 0, pad: large ? PADDING : null }).catch(() => {});
    if (!checked && room.connected()) { checked = true; checkExtras(); }
  }, SEND_MS);
}

document.addEventListener("visibilitychange", () => {
  probe.setHidden(document.hidden);
  // Tell the others right away, since timers slow down once hidden.
  if (room && !ended) room.presence(probe.outgoing()).catch(() => {});
});
probe.setHidden(document.hidden);
$("reset").addEventListener("click", () => { probe.reset(); $("copied").textContent = ""; $("fallback").hidden = true; render(); });
$("copy").addEventListener("click", async () => {
  const text = report();
  try {
    await navigator.clipboard.writeText(text);
    $("copied").textContent = "Copied. Paste it to whoever sent you the link.";
  } catch {
    $("fallback").hidden = false;
    $("fallback").value = text;
    $("fallback").select();
    $("copied").textContent = "Copying was blocked, so copy the text below.";
  }
});

requestAnimationFrame(function frame() {
  const now = performance.now();
  if (lastFrame) fps += (1000 / Math.max(1, now - lastFrame) - fps) * 0.05;
  lastFrame = now;
  view.frame(now, myPeer, order);
  requestAnimationFrame(frame);
});
setInterval(render, 250);
if (isLocal) start(openLocalRoom());
else {
  const slow = setTimeout(() => say("wait", "Still connecting", "If this doesn't change, check that you're signed in to Claude and were invited to this page."), 8000);
  const opened = await openClaudeRoom();
  clearTimeout(slow);
  if (opened) start(opened);
  else unavailable();
}
