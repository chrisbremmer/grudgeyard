// Who's here, who wants to fight, and carrying one match between two people. Everything travels as presence,
// because invited viewers may not be allowed to send events.
//
// Pairing: among people who are ready, whoever has the lowest id invites the next one, and hosts. The guest
// accepts by repeating the invitation's id. Roles never change during a match, so there is never a second host.
import { Bout, validChampion } from "../match/bout.js";
import { LatencyProbe } from "./latency-probe.js";

const INVITE_MS = 4000;   // give up on an invitation nobody answered
const START_MS = 5000;    // give up on a match whose host never spoke
const QUIET_MS = 1500;    // silence this long pauses the fight
const LOST_MS = 15000;    // and this long ends it
const GONE_MS = 4000;     // they closed the page
const MAX_NAME = 16;

export const cleanName = (name) => String(name ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, "").trim().slice(0, MAX_NAME);
const nameOf = (presence) => cleanName(typeof presence.n === "string" ? presence.n : "") || "Someone";
const champOf = (presence) => (validChampion(presence.c) ? presence.c : "knell");
const rematchId = (id) => `${id}+`;

export class Lobby {
  /** onMatch(bout, foe) starts a match on screen. onEnd(reason) says why one stopped early. */
  constructor({ room, build, now = () => performance.now(), random = Math.random, onMatch, onEnd = () => {} }) {
    Object.assign(this, { room, build, now, random, onMatch, onEnd });
    this.me = { name: "Someone", champion: "knell", changesOn: true };
    this.probe = new LatencyProbe({ now });
    this.ready = false; this.invite = null; this.accepted = null; this.bout = null; this.foe = null; this.waiting = null; this.closed = false;
    this.seen = new Map(); this.declined = new Set(); this.tick = 0;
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
      hidden: p.presence.h?.[0] === 1, changesOn: p.presence.o !== 0, wrongBuild: p.presence.b !== this.build,
    }));
  }

  setReady(ready) { this.ready = ready; this.declined.clear(); if (!ready) { this.invite = null; if (!this.bout) this.accepted = null; } this.send(); }

  #ready() { return this.#others().filter((p) => p.presence.b === this.build && p.presence.s === 1 && p.presence.h?.[0] !== 1).sort((a, b) => (a.peer < b.peer ? -1 : 1)); }

  #peers(peers, left) {
    const me = this.myId, now = this.now();
    for (const p of left) { this.probe.forget(p.peer); this.seen.delete(p.peer); if (p.peer === this.foe?.id) this.goneAt ??= now; }
    for (const p of peers) {
      if (p.sameTab || p.kind !== "viewer" || this.seen.get(p.peer) === p.presence) continue;
      this.seen.set(p.peer, p.presence);
      this.probe.receive(p.peer, p.presence, me);
      if (p.peer === this.foe?.id) this.#fromFoe(p, now);
    }
  }

  #fromFoe(p, now) {
    const { presence } = p, bout = this.bout;
    this.heardAt = now; this.goneAt = null;
    this.foe.hidden = presence.h?.[0] === 1;
    const msg = presence.g;
    if (msg && msg.k === rematchId(bout.id) && bout.again) { this.#rematch(champOf(presence)); this.bout.receive(msg); return; }
    if (msg?.k === bout.id) { this.started = true; bout.receive(msg); if (validChampion(msg.z)) this.foe.next = msg.z; }
    else if (presence.s !== 2 && this.started) this.#finish("left");
  }

  /** Call about 30 times a second while the page is visible. */
  update() {
    if (this.closed) return;
    const now = this.now();
    if (this.bout) this.#watch(now);
    else if (this.ready) this.#pair(now);
    this.send();
  }

  #pair(now) {
    const me = this.myId; if (!me) return;
    const ready = this.#ready();
    for (const p of ready) {
      const i = p.presence.i;
      if (p.peer < me && i?.to === me && typeof i.id === "string" && i.id.length < 60 && Number.isInteger(i.seed) && !this.declined.has(i.id)) {
        this.accepted = i.id; this.invite = null;
        this.#begin({ id: i.id, seat: 1, seed: i.seed, changesOn: i.on === 1, foe: p });
        return;
      }
    }
    if (this.invite) {
      const them = this.#others().find((p) => p.peer === this.invite.to);
      if (them?.presence.j === this.invite.id) { const { id, seed, on } = this.invite; this.invite = null; this.#begin({ id, seat: 0, seed, changesOn: on === 1, foe: them }); return; }
      if (!them || now - this.invite.at > INVITE_MS) this.invite = null;
      return;
    }
    const next = ready.find((p) => p.peer > me);
    if (next && !ready.some((p) => p.peer < me)) {
      const seed = Math.floor(this.random() * 2 ** 31);
      this.invite = { id: `${me.slice(0, 12)}.${seed.toString(36)}`, to: next.peer, seed, on: this.me.changesOn && next.presence.o !== 0 ? 1 : 0, at: now };
    }
  }

  #begin({ id, seat, seed, changesOn, foe }) {
    this.foe = { id: foe.peer, name: nameOf(foe.presence), hidden: false, next: null };
    this.ready = false; this.started = false; this.goneAt = null; this.heardAt = this.startedAt = this.now();
    this.#open({ id, seat, seed, changesOn, theirs: champOf(foe.presence) });
  }
  #open({ id, seat, seed, changesOn, theirs }) {
    const mine = { name: this.me.name, champion: this.me.champion }, them = { name: this.foe.name, champion: theirs };
    this.bout = new Bout({ id, me: seat, host: seat === 0, players: seat ? [them, mine] : [mine, them], changesOn, seed });
    this.foe.next = null; this.waiting = null;
    this.onMatch(this.bout, this.foe);
  }

  #watch(now) {
    const b = this.bout, quiet = now - this.heardAt;
    if (!this.started && now - this.startedAt > START_MS) { this.declined.add(b.id); this.#finish("start"); this.ready = true; return; }
    if (this.goneAt !== null && now - this.goneAt > GONE_MS) return this.#finish("gone");
    if (quiet > LOST_MS) return this.#finish("lost");
    // While they can't play, neither can we. Hidden pages stop completely, so nobody gets a free hit.
    this.waiting = !this.started ? "start" : quiet > QUIET_MS || this.goneAt !== null ? "quiet" : this.foe.hidden ? "hidden" : null;
    if (this.foe.hidden) { this.hiddenAt ??= now; if (now - this.hiddenAt > LOST_MS * 2) return this.#finish("hidden"); } else this.hiddenAt = null;
    if (b.over && b.again && b.foeAgain && this.foe.next) this.#rematch(this.foe.next);
  }

  /** Same two people, straight into another match. */
  again() { if (this.bout?.over) { this.bout.again = true; this.send(); } }
  #rematch(theirs) {
    const { id, me, seed, m } = this.bout;
    this.accepted = null;
    this.#open({ id: rematchId(id), seat: me, seed: (seed + 104729) % 2 ** 31, changesOn: m.changesOn, theirs });
  }

  leave() { if (this.bout) this.#finish(null); }
  #finish(reason) {
    const foe = this.foe, bout = this.bout;
    this.bout = null; this.foe = null; this.waiting = null; this.accepted = null; this.hiddenAt = null; this.goneAt = null;
    this.send();
    if (reason) this.onEnd(reason, foe, bout);
  }

  latency() { return this.foe ? this.probe.summary(this.foe.id) : null; }

  send() {
    if (this.closed) return;
    const { q, e, h } = this.probe.outgoing(), foe = this.foe?.id, i = this.invite;
    const g = this.bout ? { ...this.bout.message(), ...(this.bout.again ? { z: this.me.champion } : {}) } : null;
    this.room.presence({
      b: this.build, n: this.me.name, c: this.me.champion, o: this.me.changesOn ? 1 : 0, s: this.bout ? 2 : this.ready ? 1 : 0,
      i: i ? { id: i.id, to: i.to, seed: i.seed, on: i.on } : null, j: this.accepted, g, q, h, e: foe ? (e[foe] ? { [foe]: e[foe] } : {}) : {},
    }).catch(() => { this.refused = (this.refused ?? 0) + 1; });
  }
  setHidden(hidden) { this.probe.setHidden(hidden); this.send(); }
  close() { this.stop(); this.closed = true; }
}
