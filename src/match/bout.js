// One best-of-five as this computer sees it: 1v1 or 2v2, with any mix of people and computers.
//
// Who decides what: each person's computer runs their fighter and decides what hit it. The host also runs the
// rounds, the bell, the closing line and every fighter the computer plays. Fighters run elsewhere are
// "puppets" here, played back from their computer's messages.
import { createWorld, step, DT } from "../sim/world.js";
import { CHAMPIONS, PLAYABLE, championOf, braceOf } from "../sim/champions.js";
import { BEHAVIOURS, burst, sentBack, leapHeight } from "../sim/behaviours.js";
import { wallById, toGround } from "../sim/yard.js";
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
  /**
   * players is [{ name, champion, side, bot }, ...]. side is 0 or 1 and defaults to taking turns. bot is how well
   * the computer plays them (0 to 1), or null for a person. me is our seat. Seat 0 is always the host.
   * Setting `bot` here makes the computer play everyone but us.
   */
  constructor({ id, me = 0, players, host = me === 0, changesOn = true, seed = 1, bot = null }) {
    this.players = players.map((p, i) => ({ side: i % 2, bot: i === me ? null : bot, ...p }));
    Object.assign(this, { id, me, host, seed });
    this.side = this.players[me].side; this.foe = this.players.findIndex((p) => p.side !== this.side); this.clock = 0;
    this.m = createMatch({ id, seed, changesOn });
    this.away = new Map(); // the other people's computers: seat to what we've heard from them
    this.players.forEach((p, i) => { if (i !== me && p.bot === null) this.away.set(i, { inbox: new Inbox(), latest: -Infinity, health: null }); });
    this.out = new Outbox([...this.away.keys()]);
    this.stats = players.map(newStats); this.taken = [];
    this.pick = null; this.picks = null; this.again = false; this.lastKo = null; this.rung = 0;
    this.#startRound();
  }
  get remote() { return this.away.size > 0; }
  get mine() { return this.world.fighters[this.me]; }
  get theirs() { return this.world.fighters[this.foe]; }
  get over() { return this.m.phase === "end"; }
  get crowned() { const i = this.players.findIndex((p) => p.crown); return i < 0 ? null : `p${i}`; }
  get won() { return this.m.score[this.side] > this.m.score[1 - this.side]; }
  /** Which seat's computer runs this fighter. */
  #runs(seat, who) { const p = this.players[who]; return !!p && (p.bot === null ? who === seat : seat === 0); }

  #startRound() {
    const m = this.m, yard = buildYard(m.changes, m.walls), turn = [0, 0], size = [0, 1].map((s) => this.players.filter((p) => p.side === s).length);
    this.round = m.round; this.rung = 0; this.lastKo = null; this.pick = null; this.picks = null;
    this.world = createWorld({
      seed: this.seed + m.round * 7919, yard, rules: { respawn: false, ...rulesFrom(m.changes) },
      fighters: this.players.map((p, i) => {
        const facing = p.side ? 1 : -1, row = size[p.side] > 1 ? (turn[p.side]++ ? 1.6 : -1.6) : 0;
        return { id: `p${i}`, champion: p.champion, team: p.side === this.side ? 0 : 1, ...toGround(yard, facing * SPAWN, facing * row, 0.8) };
      }),
    });
    this.world.fighters.forEach((f, i) => { f.face = this.players[i].side ? -Math.PI / 2 : Math.PI / 2; f.remote = !this.#runs(this.me, i); });
    this.drift = this.players.map(() => ({ x: 0, z: 0 }));
  }

  /** Someone left a 2v2: the host's computer plays on for them. */
  standIn(seat, skill) {
    if (!this.host || !this.away.has(seat)) return;
    this.players[seat].bot = skill; this.taken.push(seat);
    const f = this.world.fighters[seat], health = this.away.get(seat).health;
    f.remote = false; f.hold = 0; if (health?.[seat]) f.energy = Math.max(0, Math.min(100, health[seat][1]));
    if (f.fall) f.fall.pit = -1;
    this.away.delete(seat); this.out.drop(seat);
  }
  /** The host says the computer has taken over these seats. */
  #handOver(seats) {
    for (const seat of seats) if (seat > 0 && seat !== this.me && this.players[seat]?.bot === null) {
      this.players[seat].bot = 0; this.taken.push(seat); this.away.delete(seat); this.out.drop(seat);
    }
    this.replaced = seats.includes(this.me);
  }

  choose(option) { if (this.m.phase === "pick" && this.m.chooser === this.side) this.pick = option; }

  /** One 60th of a second. Returns everything that happened, for drawing and sound. */
  tick(input) {
    this.clock += DT * 1000;
    const before = this.m.phase, w = this.world, fighting = before === "fight", events = [];
    const report = (e) => {
      if (!OURS.has(e.type)) return;
      const who = e.type === "wall" ? this.me : w.fighters.findIndex((f) => f.id === e.id);
      if (who >= 0 && this.#runs(this.me, who)) this.out.event(this.clock, this.round, who, e);
    };
    w.zone = zoneAt(this.m, w.yard.bell); w.bellUp = fighting && this.m.bell.up;
    if (this.remote) {
      w.events = [];
      for (const [seat, from] of this.away) this.#playback(seat, from);
      events.push(...w.events);
      // Their attacks are judged during playback, so what they did to us has to be reported from here too.
      for (const e of events) if (e.type !== "wall") report(e);
    }

    const quiet = (i) => (fighting ? i : { ...i, press: [], hold: false, cancel: false, ...(before === "over" ? {} : { mx: 0, mz: 0 }) });
    const inputs = { [`p${this.me}`]: quiet(input) };
    this.players.forEach((p, i) => { const f = w.fighters[i]; if (p.bot !== null && !f.remote) inputs[f.id] = quiet(brainFor(f)(w, f, p.bot)); });
    const stepped = step(w, inputs);
    stepped.forEach(report);
    events.push(...stepped);
    w.fighters.forEach((f, i) => { if (!f.remote) this.out.sample(this.clock, this.round, i, f); });
    this.#keepScore(events);

    if (this.host) this.#runMatch(); else this.m.t += DT;
    this.#bell(events);
    if (this.m.phase !== before || this.m.round !== this.round) events.push({ type: "phase", phase: this.m.phase, from: before });
    if (this.m.round !== this.round) this.#startRound();
    return events;
  }

  #runMatch() {
    const { yard } = this.world, fs = this.world.fighters, m = this.m, on = (side) => fs.filter((f, i) => this.players[i].side === side);
    const near = (f) => !f.dead && !f.fall && !f.launched && Math.hypot(f.x - yard.bell.x, f.z - yard.bell.z) < bellReach(yard);
    let pick = null;
    if (m.phase === "pick") {
      const people = this.players.some((p) => p.side === m.chooser && p.bot === null);
      if (!people) pick = m.t > 1.8 ? m.round % 3 : null;
      else if (m.chooser === this.side && this.pick !== null) pick = this.pick;
      else if (this.picks?.[0] === m.round) pick = this.picks[1];
    }
    const hp = yard.walls.filter((x) => !x.built).map((x) => x.hp);
    stepMatch(m, DT, { dead: [0, 1].map((s) => on(s).every((f) => f.dead)), inRing: [0, 1].map((s) => on(s).some(near)), pick }, (change) => (change ? wallsAfter(yard, change) : hp));
  }

  /** Everyone still standing on the side that rang the bell is rewarded, each on their own computer. */
  #bell(events) {
    const b = this.m.bell;
    if (b.rung <= this.rung) return;
    this.rung = b.rung;
    this.world.fighters.forEach((f, i) => {
      if (this.players[i].side !== b.by || f.dead) return;
      if (!f.remote) { f.hp = Math.min(championOf(f).hp, f.hp + BELL.health); gainEnergy(f, BELL.energy); }
      this.stats[i].bells++;
      events.push({ type: "bellRung", id: f.id, x: this.world.yard.bell.x, z: this.world.yard.bell.z });
    });
  }

  #keepScore(events) {
    const seat = (id) => this.world.fighters.findIndex((f) => f.id === id);
    for (const e of events) {
      if (e.type === "ko") { this.lastKo = e; const k = seat(e.by); if (k >= 0 && e.by !== e.id) this.stats[k].knockouts++; }
      const own = this.stats[seat(e.id)], s = e.by === e.id ? null : this.stats[seat(e.by)];
      if (own && e.type === "counter") own.blocks++;
      if (own && e.type === "burn") own.burnt += e.damage;
      if (own && e.type === "cast" && championOf(this.world.fighters[seat(e.id)]).abilities[e.ability].damage) own.casts++;
      if (own && e.type === "fall") own.fallen++;
      if (own && e.type === "slam") own.slammed++;
      if (!s) continue;
      if (e.type === "hit" || e.type === "slam") { s.damage += e.damage; if (own) own.taken += e.damage; }
      if (e.type === "hit") s.hits++;
      if (e.type === "slam") { s.slams++; if (e.broke) s.walls++; }
      if (e.type === "fall") { s.drops++; s.damage += RULES.pitDamage; if (own) own.taken += RULES.pitDamage; }
    }
  }

  // ---- the other people ----

  #playback(seat, from) {
    const w = this.world, next = from.inbox.advance(this.clock, DT * 1000, this.round), theirs = [];
    w.fighters.forEach((f, i) => {
      if (!f.remote || !this.#runs(seat, i)) return;
      theirs.push([f, i]);
      if (f.freeze > 0) f.freeze -= DT;
      if (f.hold > 0) f.hold -= DT;
      if (f.dead) f.respawn -= DT;
      if (f.fall) f.fall.t += DT;
    });
    if (!next) return;
    for (const [f, i] of theirs) { const state = next.state(i); if (state) this.#place(f, this.drift[i], state); }
    for (const { who, data } of next.due) if (w.fighters[who]?.remote) this.#apply(w, w.fighters[who], this.drift[who], data);
    for (const [f] of theirs) this.#act(w, f);
    // Health as they last reported it, once nothing that happened before that is still waiting to be shown.
    if (from.health?.round === this.round && !from.inbox.queued) for (const [f, i] of theirs) {
      const h = from.health[i]; if (h && !f.dead) { f.hp = Math.max(1, Math.min(championOf(f).hp, h[0])); f.energy = Math.max(0, Math.min(100, h[1])); }
    }
  }

  #place(f, drift, s) {
    const has = (name) => Inbox.has(s.flags, name), before = { x: f.x, z: f.z };
    f.launched = has("launched"); f.air = has("air"); f.shield = has("shield") ? 0.1 : 0; f.stun = has("stun") ? 0.1 : 0;
    f.kx = f.launched ? s.vx : 0; f.kz = f.launched ? s.vz : 0; f.vx = f.launched ? 0 : s.vx; f.vz = f.launched ? 0 : s.vz;
    const lead = f.launched || f.air || f.fall || f.dead ? 0 : LEAD;
    const x = s.x + s.vx * lead, z = s.z + s.vz * lead;
    if (f.hold > 0 && !f.launched) { drift.x = before.x - x; drift.z = before.z - z; return; } // held by our hit, waiting for theirs
    f.hold = 0;
    const settle = Math.exp(-14 * DT);
    drift.x *= settle; drift.z *= settle;
    f.x = x + drift.x; f.z = z + drift.z; f.face = s.face;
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
  #apply(w, f, drift, e) {
    const by = w.fighters.find((o) => o.id === e.by), def = championOf(f), a = Object.hasOwn(def.abilities, e.ability ?? "") ? def.abilities[e.ability] : null;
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
        BEHAVIOURS[a.kind].release?.(w, f, a);
        Object.assign(f, was); f.act = act;
        return;
      }
      case "claim": {
        // Their screen showed a hit. If we haven't ruled it one and it was close, they get it.
        const act = f.act, it = w.fighters.find((o) => o.id === e.target), far = a?.range ?? a?.reach;
        if (!far || !at || !aimed || !act || act.id !== e.ability || !it || it.remote || it.team === f.team || act.struck?.includes(it.id)) return;
        act.landed = true;
        if (Math.hypot(it.x - e.x, it.z - e.z) <= far + championOf(it).radius + CLAIM_SLACK) strike(w, it, { by: f.id, ability: a, dx: e.dx, dz: e.dz });
        f.act = act; if (a.kind === "charge" && !a.through) { act.phase = "recover"; act.t = 0; }
        return;
      }
      case "land": if (a && at) { tell({ radius: a.radius }); f.y = 0; if (a.radius) burst(w, f.id, f.team, e.x, e.z, a); } return;
      case "cancelled": f.act = null; tell(); return;
      case "hit":
        if (!at || !finite(e.damage)) return;
        if (e.launch) { f.act = null; f.hold = 0; }
        if (finite(e.energy)) gainEnergy(by, Math.min(30, Math.max(0, e.energy)));
        this.#hurt(f, e.damage); tell({ confirmed: !!by && !by.remote }); return;
      case "slam":
        if (!at || !finite(e.damage) || !finite(e.kx) || !finite(e.kz)) return;
        gainEnergy(by, RULES.slamEnergy);
        this.#hurt(f, e.damage); tell(); return;
      case "burn": this.#hurt(f, 2); if (at) tell({ damage: 2 }); return;
      case "wall": {
        const wall = wallById(w.yard, e.wall);
        if (!wall || !at || !finite(e.power) || wall.hp <= 0) return;
        wall.hp = Math.max(0, wall.hp - Math.max(1, Math.min(3, e.power)));
        emit(w, "wall", { wall: wall.id, broke: wall.hp === 0, x: e.x, z: e.z }); return;
      }
      case "fall": f.fall = { t: 0 }; f.act = null; gainEnergy(by, RULES.pitEnergy); if (at) tell(); return;
      case "climb": f.fall = null; drift.x = drift.z = 0; this.#hurt(f, RULES.pitDamage); if (at) tell(); return;
      case "ko": f.dead = true; f.act = null; f.hp = 0; f.respawn = RULES.respawn; if (at) tell({ cause: String(e.cause ?? "").slice(0, 40) }); return;
      case "counter": {
        if (!at) return;
        const it = w.fighters.find((o) => o.id === e.target);
        if (f.act) { f.act.phase = "recover"; f.act.t = 0; }
        tell();
        if (it && !it.remote && it.team !== f.team && aimed && braceOf(f)) strikeBack(w, f, it, e.dx, e.dz);
        return;
      }
      case "reflect": {
        const from = Object.hasOwn(CHAMPIONS, e.thrower ?? "") ? CHAMPIONS[e.thrower].abilities : {}, thrown = Object.hasOwn(from, e.ability ?? "") ? from[e.ability] : null;
        if (!["throw", "scatter"].includes(thrown?.kind) || !at || !aimed) return;
        const back = sentBack({ dx: -e.dx, dz: -e.dz, speed: thrown.speed, ability: thrown }, f);
        w.bricks.push({ id: w.nextId++, from: e.ability, x: e.x, z: e.z, ...back }); return;
      }
    }
  }
  #hurt(f, n) { f.hp = Math.max(0, f.hp - Math.max(0, Math.min(60, n))); }

  // ---- messages ----

  message() {
    const h = {}; this.world.fighters.forEach((f, i) => { if (!f.remote) h[i] = [Math.round(f.hp), Math.round(f.energy)]; });
    return {
      k: this.id, c: Math.round(this.clock), r: this.round, ...this.out.contents(), h, a: Object.fromEntries([...this.away].map(([seat, x]) => [seat, x.inbox.lastSeq])),
      ...(this.host ? { m: tidyMatch(this.m), ...(this.taken.length ? { u: this.taken } : {}) } : {}), ...(this.pick !== null ? { p: [this.m.round, this.pick] } : {}), ...(this.again ? { y: 1 } : {}),
    };
  }

  /** A message from the person in this seat. */
  receive(msg, seat = [...this.away.keys()][0]) {
    const from = this.away.get(seat);
    if (!from || !msg || typeof msg !== "object" || msg.k !== this.id || !finite(msg.c) || msg.c < from.latest) return;
    from.latest = msg.c;
    this.out.confirmed(seat, msg.a?.[this.me]);
    from.inbox.receive(msg, this.clock, (who) => this.#runs(seat, who));
    if (Array.isArray(msg.p) && msg.p.every(Number.isInteger) && this.players[seat].side === this.m.chooser) this.picks = msg.p;
    if (msg.h && typeof msg.h === "object") from.health = { round: msg.r, ...Object.fromEntries(Object.entries(msg.h).filter(([, v]) => Array.isArray(v) && v.length === 2 && v.every(finite))) };
    if (seat === 0) {
      if (Array.isArray(msg.u) && msg.u.length < 4) this.#handOver(msg.u);
      const m = readMatch(msg.m, this.m); if (m) this.m = m;
    }
  }
}

const newStats = () => ({ damage: 0, taken: 0, hits: 0, casts: 0, slams: 0, walls: 0, drops: 0, fallen: 0, blocks: 0, bells: 0, burnt: 0, knockouts: 0, slammed: 0 });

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
