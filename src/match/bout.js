// One best-of-five as this computer sees it: against another person, or against the computer.
//
// Who decides what: each side runs its own fighter and decides what hit it. The host also runs the rounds,
// the bell and the closing line. The other fighter is a "puppet", played back from their messages.
import { createWorld, step, DT } from "../sim/world.js";
import { CHAMPIONS, PLAYABLE, championOf, braceOf } from "../sim/champions.js";
import { BEHAVIOURS, burst, sentBack, leapHeight } from "../sim/behaviours.js";
import { wallById } from "../sim/yard.js";
import { strike, strikeBack, gainEnergy, emit, RULES } from "../sim/combat.js";
import { CHANGES, buildYard, rulesFrom, wallsAfter } from "../sim/changes.js";
import { brainFor } from "../sim/brains.js";
import { createMatch, stepMatch, zoneAt, bellReach, BELL, WINS } from "./rules.js";
import { Outbox, Inbox } from "../net/stream.js";

const OURS = new Set(["cast", "release", "cancelled", "claim", "land", "hit", "slam", "fall", "climb", "ko", "counter", "reflect", "burn", "wall"]);
const SPAWN = 8.4;
const CLAIM_SLACK = 0.7;  // benefit of the doubt, in metres, when the attacker's screen showed a clean hit
const LEAD = 0.05;        // seconds of movement to add, so a running opponent is drawn nearer to where they are
const finite = (v) => typeof v === "number" && Number.isFinite(v);

export class Bout {
  /** me is 0 or 1. players is [{ name, champion }, ...]. With bot set (0 to 1), the computer plays the other side. */
  constructor({ id, me = 0, players, host = true, changesOn = true, seed = 1, bot = null }) {
    Object.assign(this, { id, me, players, host, bot, seed });
    this.foe = 1 - me; this.clock = 0;
    this.m = createMatch({ id, seed, changesOn });
    this.out = new Outbox(); this.in = new Inbox();
    this.stats = [newStats(), newStats()];
    this.pick = null; this.again = false; this.foeAgain = false; this.lastKo = null; this.rung = 0; this.heardAt = null; this.latest = -Infinity;
    this.#startRound();
  }
  get remote() { return this.bot === null; }
  get mine() { return this.world.fighters[this.me]; }
  get theirs() { return this.world.fighters[this.foe]; }
  get over() { return this.m.phase === "end"; }

  #startRound() {
    const m = this.m;
    this.round = m.round; this.rung = 0; this.lastKo = null; this.pick = null;
    this.world = createWorld({
      seed: this.seed + m.round * 7919, yard: buildYard(m.changes, m.walls), rules: { respawn: false, ...rulesFrom(m.changes) },
      fighters: this.players.map((p, i) => ({ id: `p${i}`, champion: p.champion, team: i === this.me ? 0 : 1, x: i ? SPAWN : -SPAWN, z: 0 })),
    });
    this.world.fighters.forEach((f, i) => { f.face = i ? -Math.PI / 2 : Math.PI / 2; });
    this.theirs.remote = this.remote;
    this.drift = { x: 0, z: 0 };
  }

  choose(option) { if (this.m.phase === "pick" && this.m.chooser === this.me) this.pick = option; }

  /** One 60th of a second. Returns everything that happened, for drawing and sound. */
  tick(input) {
    this.clock += DT * 1000;
    const before = this.m.phase, w = this.world, fighting = before === "fight", events = [];
    w.zone = zoneAt(this.m, w.yard.bell); w.bellUp = fighting && this.m.bell.up;
    const own = `p${this.me}`;
    if (this.remote) {
      w.events = [];
      this.#playback(events);
      // Their attacks are judged during playback, so what they did to us has to be reported from here too.
      for (const e of events) if (OURS.has(e.type) && e.id === own) this.out.event(this.clock, this.round, e);
    }

    const quiet = (i) => (fighting ? i : { ...i, press: [], hold: false, cancel: false, ...(before === "over" ? {} : { mx: 0, mz: 0 }) });
    const inputs = { [`p${this.me}`]: quiet(input) };
    if (!this.remote) inputs[`p${this.foe}`] = quiet(brainFor(this.theirs)(w, this.theirs, this.bot));
    const stepped = step(w, inputs);
    for (const e of stepped) if (this.remote && OURS.has(e.type) && (e.type === "wall" || e.id === own)) this.out.event(this.clock, this.round, e);
    events.push(...stepped);
    this.out.sample(this.clock, this.round, this.mine);
    this.#keepScore(events);

    if (this.host) this.#runMatch(); else this.m.t += DT;
    this.#bell(events);
    if (this.m.phase !== before || this.m.round !== this.round) events.push({ type: "phase", phase: this.m.phase, from: before });
    if (this.m.round !== this.round) this.#startRound();
    return events;
  }

  #runMatch() {
    const { yard } = this.world, fs = this.world.fighters;
    const inRing = fs.map((f) => !f.dead && !f.fall && !f.launched && Math.hypot(f.x - yard.bell.x, f.z - yard.bell.z) < bellReach(yard));
    let pick = null;
    if (this.m.phase === "pick") {
      if (this.m.chooser === this.me) pick = this.pick;
      else if (!this.remote) pick = this.m.t > 1.8 ? this.m.round % 3 : null;
      else if (this.foePick?.[0] === this.m.round) pick = this.foePick[1];
    }
    const hp = yard.walls.filter((x) => !x.built).map((x) => x.hp);
    stepMatch(this.m, DT, { dead: fs.map((f) => f.dead), inRing, pick }, (change) => (change ? wallsAfter(yard, change) : hp));
  }

  /** Whoever rang the bell collects on their own computer. */
  #bell(events) {
    const b = this.m.bell;
    if (b.rung <= this.rung) return;
    this.rung = b.rung;
    const f = this.world.fighters[b.by];
    if (!f) return;
    if (!f.remote && !f.dead) { f.hp = Math.min(championOf(f).hp, f.hp + BELL.health); gainEnergy(f, BELL.energy); }
    events.push({ type: "bellRung", id: f.id, x: this.world.yard.bell.x, z: this.world.yard.bell.z });
  }

  #keepScore(events) {
    for (const e of events) {
      if (e.type === "ko") this.lastKo = e;
      const by = e.by === "p0" ? 0 : e.by === "p1" ? 1 : null;
      if (by === null || e.id === e.by) continue;
      const s = this.stats[by];
      if (e.type === "hit" || e.type === "slam") s.damage += e.damage;
      if (e.type === "slam") { s.slams++; if (e.broke) s.walls++; }
      if (e.type === "fall") { s.drops++; s.damage += RULES.pitDamage; }
    }
  }

  // ---- the other player ----

  #playback(events) {
    const f = this.theirs, w = this.world, next = this.in.advance(this.clock, DT * 1000, this.round);
    if (f.freeze > 0) f.freeze -= DT;
    if (f.hold > 0) f.hold -= DT;
    if (f.dead) f.respawn -= DT;
    if (f.fall) f.fall.t += DT;
    if (!next) return;
    const { state } = next;
    if (state) this.#place(f, state);
    for (const e of next.due) this.#apply(w, f, e);
    this.#act(w, f);
    events.push(...w.events);
  }

  #place(f, s) {
    const has = (name) => Inbox.has(s.flags, name), before = { x: f.x, z: f.z };
    f.launched = has("launched"); f.air = has("air"); f.shield = has("shield") ? 0.1 : 0; f.stun = has("stun") ? 0.1 : 0;
    f.kx = f.launched ? s.vx : 0; f.kz = f.launched ? s.vz : 0; f.vx = f.launched ? 0 : s.vx; f.vz = f.launched ? 0 : s.vz;
    const lead = f.launched || f.air || f.fall || f.dead ? 0 : LEAD;
    const x = s.x + s.vx * lead, z = s.z + s.vz * lead;
    if (f.hold > 0 && !f.launched) { this.drift = { x: before.x - x, z: before.z - z }; return; } // held by our hit, waiting for theirs
    f.hold = 0;
    const settle = Math.exp(-14 * DT);
    this.drift.x *= settle; this.drift.z *= settle;
    f.x = x + this.drift.x; f.z = z + this.drift.z; f.face = s.face;
    if (!f.act || f.act.phase !== "active" || !f.air) f.y = s.y;
    // Events normally say these first. The flags put things right if anything was missed.
    if (!has("fall") && f.fall && f.fall.t > 1) f.fall = null;
    if (has("dead") && !f.dead) { f.dead = true; f.act = null; f.respawn = RULES.respawn; }
  }

  /** Their current move, timed here between the events that start and end it. */
  #act(w, f) {
    const act = f.act; if (!act) return;
    const a = championOf(f).abilities[act.id];
    act.t += DT;
    if (act.phase === "windup") { act.t = Math.min(act.t, a.windup); act.dx = Math.sin(f.face); act.dz = Math.cos(f.face); }
    else if (act.phase === "active") {
      if ((a.kind === "charge" && (a.through || !act.landed)) || a.kind === "flurry") this.#theirActive(w, f, a);
      if (a.kind === "leap") f.y = leapHeight(a, Math.min(1, act.t / a.active));
      if (f.act && act.t >= a.active) { act.phase = "recover"; act.t = 0; }
    } else if (act.t >= a.recover) f.act = null;
  }
  #theirActive(w, f, a) {
    const { act } = f;
    BEHAVIOURS[a.kind].during(w, f, a);
    if (f.act === null) f.act = act;
  }

  /** Something their computer says happened. Unknown or malformed messages are ignored. */
  #apply(w, f, e) {
    const me = this.mine, def = championOf(f), a = Object.hasOwn(def.abilities, e.ability ?? "") ? def.abilities[e.ability] : null;
    const at = finite(e.x) && finite(e.z) && Math.abs(e.x) < 60 && Math.abs(e.z) < 60;
    const aimed = finite(e.dx) && finite(e.dz) && Math.hypot(e.dx, e.dz) < 1.1;
    const tell = (extra = {}) => emit(w, e.type, { ...e, id: f.id, ...extra });
    switch (e.type) {
      case "cast":
        if (!a) return;
        f.act = { id: e.ability, phase: "windup", t: 0, dx: Math.sin(f.face), dz: Math.cos(f.face), tx: f.x, tz: f.z, flip: f.swings++ % 2 === 1 };
        tell(); return;
      case "release": {
        if (!a || !at || !aimed || !finite(e.tx) || !finite(e.tz)) return;
        f.act = { flip: f.act?.flip ?? false, id: e.ability, phase: "active", t: 0, dx: e.dx, dz: e.dz, tx: e.tx, tz: e.tz };
        tell();
        const { act } = f, was = { x: f.x, z: f.z, air: f.air };
        f.x = e.x; f.z = e.z; // judge it from where they really were
        const hp = me.hp;
        BEHAVIOURS[a.kind].release?.(w, f, a);
        Object.assign(f, was); f.act = act;
        if (a.kind === "arc" && me.hp < hp) act.landed = true;
        return;
      }
      case "claim": {
        // Their screen showed a hit. If we haven't ruled it one and it was close, they get it.
        const act = f.act;
        if (!a || !at || !aimed || !act || act.id !== e.ability || act.landed) return;
        act.landed = true; (act.struck ??= []).push(me.id);
        const reach = (a.range ?? a.reach) + championOf(me).radius + CLAIM_SLACK;
        if (Math.hypot(me.x - e.x, me.z - e.z) <= reach) strike(w, me, { by: f.id, ability: a, dx: e.dx, dz: e.dz });
        f.act = act; if (a.kind === "charge" && !a.through) { act.phase = "recover"; act.t = 0; }
        return;
      }
      case "land": if (a && at) { tell({ radius: a.radius }); f.y = 0; if (a.radius) burst(w, f.id, f.team, e.x, e.z, a); } return;
      case "cancelled": f.act = null; tell(); return;
      case "hit":
        if (!at || !finite(e.damage)) return;
        if (e.launch) { f.act = null; f.hold = 0; }
        if (e.by === me.id && finite(e.energy)) gainEnergy(me, Math.min(30, Math.max(0, e.energy)));
        this.#hurt(f, e.damage); tell({ confirmed: e.by === me.id }); return;
      case "slam":
        if (!at || !finite(e.damage) || !finite(e.kx) || !finite(e.kz)) return;
        if (e.by === me.id) gainEnergy(me, RULES.slamEnergy);
        this.#hurt(f, e.damage); tell(); return;
      case "burn": this.#hurt(f, 2); if (at) tell({ damage: 2 }); return;
      case "wall": {
        const wall = wallById(w.yard, e.wall);
        if (!wall || !at || !finite(e.power) || wall.hp <= 0) return;
        wall.hp = Math.max(0, wall.hp - Math.max(1, Math.min(3, e.power)));
        emit(w, "wall", { wall: wall.id, broke: wall.hp === 0, x: e.x, z: e.z }); return;
      }
      case "fall": f.fall = { t: 0 }; f.act = null; if (e.by === me.id) gainEnergy(me, RULES.pitEnergy); if (at) tell(); return;
      case "climb": f.fall = null; this.drift = { x: 0, z: 0 }; this.#hurt(f, RULES.pitDamage); if (at) tell(); return;
      case "ko": f.dead = true; f.act = null; f.hp = 0; f.respawn = RULES.respawn; if (at) tell({ cause: String(e.cause ?? "").slice(0, 40) }); return;
      case "counter":
        if (!at) return;
        if (f.act) { f.act.phase = "recover"; f.act.t = 0; }
        tell();
        if (e.target === me.id && aimed && braceOf(f)) strikeBack(w, f, me, e.dx, e.dz);
        return;
      case "reflect": {
        const thrown = CHAMPIONS[me.champion].abilities[e.ability];
        if (!["throw", "scatter"].includes(thrown?.kind) || !at || !aimed) return;
        const back = sentBack({ dx: -e.dx, dz: -e.dz, speed: thrown.speed, ability: thrown }, f);
        w.bricks.push({ id: w.nextId++, from: e.ability, x: e.x, z: e.z, ...back }); return;
      }
    }
  }
  #hurt(f, n) { f.hp = Math.max(0, f.hp - Math.max(0, Math.min(60, n))); }

  // ---- messages ----

  message() {
    const f = this.mine;
    return {
      k: this.id, c: Math.round(this.clock), ...this.out.contents(), h: [Math.round(f.hp), Math.round(f.energy)], a: this.in.lastSeq,
      ...(this.host ? { m: tidyMatch(this.m) } : {}), ...(this.pick !== null ? { p: [this.m.round, this.pick] } : {}), ...(this.again ? { y: 1 } : {}),
    };
  }

  receive(msg, now = this.clock) {
    if (!msg || typeof msg !== "object" || msg.k !== this.id || !finite(msg.c) || msg.c < this.latest) return;
    this.latest = msg.c; this.heardAt = now;
    this.out.confirmed(msg.a);
    this.in.receive(msg, this.clock);
    if (msg.y === 1) this.foeAgain = true;
    if (Array.isArray(msg.p) && msg.p.every(Number.isInteger)) this.foePick = msg.p;
    // Health as they last reported it, once no hit is still on its way to us.
    if (Array.isArray(msg.h) && msg.h.every(finite)) this.reported = msg.h;
    if (!this.host) { const m = readMatch(msg.m, this.m); if (m) this.m = m; }
  }
}

const newStats = () => ({ damage: 0, slams: 0, walls: 0, drops: 0 });

/** Rounded, to keep messages small. The random state stays with the host. */
function tidyMatch(m) {
  const r = (v) => Math.round(v * 100) / 100, b = m.bell;
  // No nulls: the live channel may treat them as "delete this".
  const seat = (v) => v ?? -1;
  return { r: m.round, f: m.phase, t: r(m.t), s: m.score, x: m.changes, w: m.walls ?? 0, o: m.options, q: seat(m.chooser), n: seat(m.winner), on: m.changesOn ? 1 : 0, b: [b.up ? 1 : 0, r(b.wait), seat(b.owner), r(b.hold), b.rung, seat(b.by)] };
}
function readMatch(x, old) {
  const seat = (v) => v === -1 || v === 0 || v === 1, named = (v) => (v === -1 ? null : v);
  if (!x || !Number.isInteger(x.r) || x.r < old.round || x.r > 200 || !["ready", "fight", "over", "pick", "end"].includes(x.f) || !finite(x.t)) return null;
  const known = (list) => Array.isArray(list) && list.length < 20 && list.every((id) => typeof id === "string" && Object.hasOwn(CHANGES, id));
  if (!known(x.x) || !known(x.o) || !Array.isArray(x.s) || x.s.length !== 2 || !x.s.every((n) => Number.isInteger(n) && n >= 0 && n <= WINS)) return null;
  if (!(x.w === 0 || (Array.isArray(x.w) && x.w.length < 60 && x.w.every(finite))) || !seat(x.q) || !seat(x.n)) return null;
  const b = x.b;
  if (!Array.isArray(b) || b.length !== 6 || !finite(b[1]) || !finite(b[3]) || !Number.isInteger(b[4]) || !seat(b[2]) || !seat(b[5])) return null;
  return { ...old, round: x.r, phase: x.f, t: x.t, score: x.s, changes: x.x, walls: x.w || null, options: x.o, chooser: named(x.q), winner: named(x.n), changesOn: x.on === 1, bell: { up: b[0] === 1, wait: b[1], owner: named(b[2]), hold: b[3], rung: b[4], by: named(b[5]) } };
}
export const validChampion = (id) => PLAYABLE.includes(id);
