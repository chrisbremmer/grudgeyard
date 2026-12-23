// Who's here, who wants to fight, and carrying one match between two to four people. Everything travels as
// presence, because invited viewers may not be allowed to send events.
//
// Forming a match: among the people ready for the same kind of match, whoever has the lowest id hosts. They
// invite the others with the full line-up, and each accepts by repeating the invitation's id. Roles never
// change during a match, so there is never a second host.
import { Bout, validChampion } from "../match/bout.js";
import { LatencyProbe } from "./latency-probe.js";
import { best } from "../match/awards.js";
import { PLAYABLE } from "../sim/champions.js";

const INVITE_MS = 4000;   // give up on an invitation nobody answered
const START_MS = 5000;    // give up on a match whose host never spoke
const QUIET_MS = 1500;    // silence this long pauses the fight
const LOST_MS = 15000;    // and this long ends it
const GONE_MS = 4000;     // they closed the page
const GATHER_MS = 5000;   // in 2v2, how long to wait for more people before computers fill in
const MAX_NAME = 16;
/** Kinds of match. "together" is two people against two computers. */
export const MODES = { duel: "1 against 1", pairs: "2 against 2", together: "Together against computers" };

export const cleanName = (name) => String(name ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, "").trim().slice(0, MAX_NAME);
const nameOf = (presence) => cleanName(typeof presence.n === "string" ? presence.n : "") || "Someone";
const champOf = (presence) => (validChampion(presence.c) ? presence.c : "knell");
const modeOf = (presence) => (Object.hasOwn(MODES, presence.w ?? "") ? presence.w : "duel");
const rematchId = (id) => `${id}+`;


export class Lobby {
  /** onMatch(bout) starts a match on screen. onEnd(reason, name) says why one stopped early. onSwap(name) says a computer took over for someone. */
  constructor({ room, build, now = () => performance.now(), random = Math.random, onMatch, onEnd = () => {}, onSwap = () => {} }) {
    Object.assign(this, { room, build, now, random, onMatch, onEnd, onSwap });
    this.me = { name: "Someone", champion: "knell", changesOn: true, mode: "duel", skill: 0.35 };
    this.probe = new LatencyProbe({ now });
    this.ready = false; this.invite = null; this.accepted = null; this.bout = null; this.closed = false; this.gatherAt = null;
    this.mates = new Map(); // seat to the other people in our match
    this.waiting = null; this.waitingFor = null;
    this.seen = new Map(); this.declined = new Set();
    this.stop = room.onPeers(({ peers, left }) => this.#peers(peers, left), () => { this.closed = true; });
  }

  get myId() { return this.room.peers().find((p) => p.sameTab)?.peer ?? null; }
  #others() {
    // A copy of my own page that an app keeps hidden isn't a person.
    return this.room.peers().filter((p) => p.kind === "viewer" && !p.sameTab && !(p.isMe && p.presence.h?.[0] === 1));
  }
  people() {
    return this.#others().filter((p) => p.presence.b !== undefined).map((p) => ({
      id: p.peer, name: nameOf(p.presence), mine: p.isMe, champion: champOf(p.presence), ready: p.presence.s === 1, busy: p.presence.s === 2,
      hidden: p.presence.h?.[0] === 1, changesOn: p.presence.o !== 0, wrongBuild: p.presence.b !== this.build, mode: modeOf(p.presence),
    }));
  }

  setReady(ready) {
    this.ready = ready; this.declined.clear(); this.gatherAt = null;
    if (!ready) { this.invite = null; if (!this.bout) this.accepted = null; }
    this.send();
  }

  #ready() { return this.#others().filter((p) => p.presence.b === this.build && p.presence.s === 1 && p.presence.h?.[0] !== 1 && modeOf(p.presence) === this.me.mode).sort((a, b) => (a.peer < b.peer ? -1 : 1)); }
  /** Seconds until computers fill the empty places in a 2v2, or null. */
  get startsIn() { return this.gatherAt === null ? null : Math.max(0, Math.ceil((GATHER_MS - (this.now() - this.gatherAt)) / 1000)); }

  #peers(peers, left) {
    const me = this.myId, now = this.now();
    for (const p of left) { this.probe.forget(p.peer); this.seen.delete(p.peer); for (const mate of this.mates.values()) if (mate.id === p.peer) mate.goneAt ??= now; }
    for (const p of peers) {
      if (p.sameTab || p.kind !== "viewer" || this.seen.get(p.peer) === p.presence) continue;
      this.seen.set(p.peer, p.presence);
      this.probe.receive(p.peer, p.presence, me);
      for (const mate of this.mates.values()) if (mate.id === p.peer) { this.#hear(mate, p.presence, now); break; }
    }
  }

  #hear(mate, presence, now) {
    const bout = this.bout, msg = presence.g;
    mate.heardAt = now; mate.goneAt = null; mate.hidden = presence.h?.[0] === 1;
    if (msg && typeof msg === "object" && msg.k === bout.id) {
      mate.started = true; bout.receive(msg, mate.seat); mate.again = msg.y === 1;
      if (validChampion(msg.z)) mate.next = msg.z;
      if (mate.seat === 0) {
        if (bout.replaced) { this.#finish("replaced", mate.name); return; }
        for (const seat of bout.taken) if (this.mates.has(seat)) this.#swapped(seat);
      }
    } else if (msg && typeof msg === "object" && msg.k === rematchId(bout.id)) { mate.again = true; mate.next = champOf(presence); } // they've already moved on to the next one
    else if (presence.s !== 2 && mate.started) this.#lose(mate, "left");
  }

  /** Call about 30 times a second while the page is visible. */
  update() {
    if (this.closed) return;
    const now = this.now();
    if (this.bout) this.#watch(now);
    else if (this.ready) this.#form(now);
    this.send();
  }

  #form(now) {
    const me = this.myId; if (!me) return;
    const ready = this.#ready();
    for (const p of ready) {
      const i = p.presence.i;
      if (!(p.peer < me) || typeof i?.id !== "string" || i.id.length > 60 || !Number.isInteger(i.seed) || this.declined.has(i.id)) continue;
      const players = readLineUp(i.p), seat = players?.findIndex((x) => x.peer === me) ?? -1;
      if (seat < 1 || players[0].peer !== p.peer) continue;
      this.accepted = i.id; this.invite = null;
      this.#begin({ id: i.id, seed: i.seed, changesOn: i.on === 1, seat, players });
      return;
    }
    if (this.invite) {
      const { id, seed, on, players, at } = this.invite, guests = players.slice(1).filter((x) => x.peer);
      const there = guests.map((x) => this.#others().find((p) => p.peer === x.peer));
      if (there.every((p) => p?.presence.j === id)) { this.invite = null; this.#begin({ id, seed, changesOn: on === 1, seat: 0, players }); return; }
      if (there.some((p) => !p) || now - at > INVITE_MS) this.invite = null;
      return;
    }
    if (!ready.length) { this.gatherAt = null; return; }
    const { mode } = this.me;
    if (mode === "pairs") { this.gatherAt ??= now; if (ready.length < 3 && now - this.gatherAt < GATHER_MS) return; }
    if (ready[0].peer < me) return; // they'll invite us
    this.invite = this.#lineUp(me, ready.slice(0, mode === "pairs" ? 3 : 1), now);
  }

  /** Decide who's on which side, and who the computer plays. */
  #lineUp(me, guests, now) {
    const { mode, skill } = this.me, seed = Math.floor(this.random() * 2 ** 31);
    const person = (p, side) => ({ peer: p.peer, name: nameOf(p.presence), champion: champOf(p.presence), side, bot: null });
    const players = [{ peer: me, name: this.me.name, champion: this.me.champion, side: 0, bot: null }];
    if (mode !== "pairs") players.push(person(guests[0], mode === "duel" ? 1 : 0));
    else { const ally = guests.length > 1 ? seed % guests.length : -1; guests.forEach((p, i) => players.push(person(p, i === ally ? 0 : 1))); }
    if (mode !== "duel") fillWithComputers(players, seed, skill);
    return { id: `${me.slice(0, 12)}.${seed.toString(36)}`, seed, players, on: this.me.changesOn && guests.every((p) => p.presence.o !== 0) ? 1 : 0, at: now };
  }

  #begin({ id, seed, changesOn, seat, players }) {
    const now = this.now();
    this.ready = false; this.gatherAt = null; this.startedAt = now;
    this.mates = new Map(players.flatMap((p, i) => (p.peer && i !== seat ? [[i, { seat: i, id: p.peer, name: p.name, hidden: false, next: null, again: false, started: false, heardAt: now, goneAt: null, hiddenAt: null }]] : [])));
    this.#open({ id, seed, changesOn, seat, players: players.map(({ name, champion, side, bot }) => ({ name, champion, side, bot })) });
  }
  #open({ id, seed, changesOn, seat, players }) {
    this.bout = new Bout({ id, me: seat, players, changesOn, seed });
    for (const mate of this.mates.values()) { mate.next = null; mate.again = false; }
    this.waiting = this.waitingFor = null;
    this.onMatch(this.bout);
  }

  /** Someone can't carry on. A 2v2 continues with a computer in their place, unless they were the host. */
  #lose(mate, reason) {
    const bout = this.bout;
    if (bout.players.length < 3 || mate.seat === 0) { this.#finish(reason, mate.name); return; }
    if (!bout.host) return; // the host will say
    bout.standIn(mate.seat, this.me.skill); this.#swapped(mate.seat);
  }
  #swapped(seat) { const { name } = this.mates.get(seat); this.mates.delete(seat); this.onSwap(name); }

  #watch(now) {
    const b = this.bout; this.waiting = this.waitingFor = null;
    for (const mate of [...this.mates.values()]) {
      const quiet = now - mate.heardAt, late = !mate.started && now - this.startedAt > START_MS;
      if (late && (mate.seat === 0 || b.players.length < 3)) { this.declined.add(b.id); this.#finish("start", mate.name); this.ready = true; return; }
      if (mate.hidden) mate.hiddenAt ??= now; else mate.hiddenAt = null;
      const reason = late ? "lost" : mate.goneAt !== null && now - mate.goneAt > GONE_MS ? "gone" : quiet > LOST_MS ? "lost" : mate.hidden && now - mate.hiddenAt > LOST_MS * 2 ? "hidden" : null;
      if (reason) { this.#lose(mate, reason); if (!this.bout) return; if (!this.mates.has(mate.seat)) continue; }
      // While they can't play, neither can we. Hidden pages stop completely, so nobody gets a free hit.
      const waiting = !mate.started ? "start" : quiet > QUIET_MS || mate.goneAt !== null ? "quiet" : mate.hidden ? "hidden" : null;
      if (waiting && !this.waiting) { this.waiting = waiting; this.waitingFor = mate.name; }
    }
    if (b.over && b.again && [...this.mates.values()].every((mate) => mate.again && mate.next)) this.#rematch();
  }

  /** Same people, straight into another match. */
  again() { if (this.bout?.over) { this.bout.again = true; this.send(); } }
  /** Who we're waiting on for a rematch, and who has already asked. */
  rematchers() { const all = [...this.mates.values()]; return { waiting: all.filter((m) => !m.again).map((m) => m.name), asked: all.filter((m) => m.again).map((m) => m.name) }; }
  #rematch() {
    const { id, me, seed, m, players } = this.bout, star = best(this.bout);
    this.accepted = null;
    this.#open({ id: rematchId(id), seat: me, seed: (seed + 104729) % 2 ** 31, changesOn: m.changesOn, players: players.map((p, i) => ({ ...p, crown: i === star, champion: i === me ? this.me.champion : this.mates.get(i)?.next ?? p.champion })) });
  }

  leave() { if (this.bout) this.#finish(null); }
  #finish(reason, name) {
    this.bout = null; this.mates = new Map(); this.waiting = this.waitingFor = null; this.accepted = null;
    this.send();
    if (reason) this.onEnd(reason, name);
  }

  /** The slowest connection in our match. */
  latency() { return [...this.mates.values()].map((m) => this.probe.summary(m.id)).filter(Boolean).sort((a, b) => (b.median ?? 0) - (a.median ?? 0))[0] ?? null; }

  send() {
    if (this.closed) return;
    const { q, e, h } = this.probe.outgoing(), i = this.invite, heard = {};
    for (const mate of this.mates.values()) if (e[mate.id]) heard[mate.id] = e[mate.id];
    const g = this.bout ? { ...this.bout.message(), ...(this.bout.again ? { z: this.me.champion } : {}) } : null;
    this.room.presence({
      b: this.build, n: this.me.name, c: this.me.champion, w: this.me.mode, o: this.me.changesOn ? 1 : 0, s: this.bout ? 2 : this.ready ? 1 : 0,
      i: i ? { id: i.id, seed: i.seed, on: i.on, p: i.players.map((x) => [x.peer, x.name, x.champion, x.side, x.bot ?? -1]) } : null, j: this.accepted, g, q, h, e: heard,
    }).catch(() => { this.refused = (this.refused ?? 0) + 1; });
  }
  setHidden(hidden) { this.probe.setHidden(hidden); this.send(); }
  close() { this.stop(); this.closed = true; }
}

const COMPUTERS = ["Clod", "Pebble", "Gristle", "Soot", "Nubbin", "Thud", "Crumb", "Splint"];
export const computerName = (seed, n = 0) => COMPUTERS[(seed + n * 3) % COMPUTERS.length];

/** Fill a 2v2 up to two a side. Nobody shares a fighter with their teammate if it can be helped. */
export function fillWithComputers(players, seed, skill) {
  for (let n = 0; players.length < 4; n++) {
    const side = players.filter((p) => p.side === 0).length < 2 ? 0 : 1, taken = players.filter((p) => p.side === side).map((p) => p.champion);
    const free = PLAYABLE.filter((id) => !taken.includes(id));
    players.push({ peer: "", name: computerName(seed, n), champion: free[(seed >>> (n * 3)) % free.length], side, bot: skill });
  }
  return players;
}

function readLineUp(list) {
  if (!Array.isArray(list) || ![2, 4].includes(list.length)) return null;
  const out = [];
  for (const x of list) {
    if (!Array.isArray(x)) return null;
    const [peer, name, champion, side, bot] = x;
    if (typeof peer !== "string" || !validChampion(champion) || ![0, 1].includes(side) || !Number.isFinite(bot) || bot > 1) return null;
    out.push({ peer, name: cleanName(typeof name === "string" ? name : "") || "Someone", champion, side, bot: peer ? null : Math.max(0, bot) });
  }
  return out[0].peer && out.filter((p) => p.side === 0).length === out.length / 2 ? out : null;
}
