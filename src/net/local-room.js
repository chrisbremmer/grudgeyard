// A stand-in for the artifact `room`, for development and tests. Same calls, over BroadcastChannel.
// It copies the limits that matter: about 30 presence sends a second with the latest value winning,
// a 4 KiB cap, one delivery per frame, and optional delay, jitter and packet loss.

const SEND_INTERVAL = 1000 / 30;
const KEEPALIVE = 1000;
const PEER_TIMEOUT = 4000;
const MAX_BYTES = 4096;
const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)).length;
const invalid = (message) => Object.assign(new Error(message), { code: "invalid_argument" });

export class LocalRoom {
  #channel;
  #sim;
  #random;
  #peers = new Map();
  #snapshot = Object.freeze([]);
  #presence = {};
  #rev = 0;
  #sendTimer = null;
  #lastSend = -Infinity;
  #topics = new Map();
  #peerHandlers = new Set();
  #changed = { joined: new Set(), left: new Map(), updated: new Set() };
  #frame = null;
  #timers = new Set();
  #keepalive;
  #children = new Map();
  #name;
  #closed = false;

  constructor({ name = "grudgeyard", delay = 0, jitter = 0, loss = 0, random = Math.random, peer } = {}) {
    this.name = name;
    this.#name = name;
    this.#sim = { delay, jitter, loss };
    this.#random = random;
    this.peer = peer ?? Array.from({ length: 16 }, () => "abcdefghjkmnpqrstuvwxyz23456789"[Math.floor(Math.random() * 31)]).join("");
    this.#channel = new BroadcastChannel(name);
    this.#channel.onmessage = (event) => this.#receive(event.data);
    this.#setPeer(this.peer, {}, 0);
    this.#post({ type: "hello" });
    this.#flush();
    this.#keepalive = setInterval(() => {
      this.#flush();
      const now = Date.now();
      for (const [id, entry] of this.#peers) if (id !== this.peer && now - entry.seen > PEER_TIMEOUT) this.#drop(id);
    }, KEEPALIVE);
  }

  connected() { return true; }
  onConnection(handler) { queueMicrotask(() => handler(true)); return () => {}; }
  peers() { return this.#snapshot; }

  onPeers(handler) {
    const entry = { handler, first: true };
    this.#peerHandlers.add(entry);
    this.#schedule();
    return () => this.#peerHandlers.delete(entry);
  }

  async presence(patch) {
    const next = { ...this.#presence };
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) delete next[key];
      else next[key] = value;
    }
    if (bytes(next) > MAX_BYTES) throw invalid("presence is over 4 KiB");
    this.#presence = next;
    this.#setPeer(this.peer, structuredClone(next), ++this.#rev);
    if (this.#sendTimer) return;
    const wait = Math.max(0, SEND_INTERVAL - (performance.now() - this.#lastSend));
    this.#sendTimer = setTimeout(() => this.#flush(), wait);
  }

  async emit(topic, data) {
    if (bytes(data ?? null) > MAX_BYTES) throw invalid("data is over 4 KiB");
    const message = { type: "emit", topic, data };
    this.#post(message);
    this.#simulate(() => this.#deliver({ ...message, from: this.peer }), this.#sim.delay);
  }

  on(topic, handler) {
    if (!this.#topics.has(topic)) this.#topics.set(topic, new Set());
    this.#topics.get(topic).add(handler);
    return () => this.#topics.get(topic).delete(handler);
  }

  async join(name) {
    if (!/^[a-z0-9][a-z0-9_.-]{0,47}$/.test(name)) throw invalid("bad room name");
    if (!this.#children.has(name)) {
      this.#children.set(name, new LocalRoom({ ...this.#sim, name: `${this.#name}/${name}`, random: this.#random, peer: this.peer }));
    }
    return this.#children.get(name);
  }

  async leave() { this.close(); }

  close() {
    if (this.#closed) return;
    this.#closed = true;
    for (const child of this.#children.values()) child.close();
    this.#channel.postMessage({ type: "bye", from: this.peer });
    clearInterval(this.#keepalive);
    clearTimeout(this.#sendTimer);
    for (const timer of this.#timers) clearTimeout(timer);
    this.#peerHandlers.clear();
    this.#topics.clear();
    this.#channel.close();
  }

  #flush() {
    clearTimeout(this.#sendTimer);
    this.#sendTimer = null;
    this.#lastSend = performance.now();
    this.#post({ type: "presence", presence: this.#presence, rev: this.#rev });
  }

  #post(message) { this.#channel.postMessage({ ...message, from: this.peer }); }

  #receive(message) {
    if (message.type === "bye") return this.#drop(message.from);
    if (message.type === "hello") return this.#flush();
    this.#simulate(() => this.#deliver(message), this.#sim.delay);
  }

  #simulate(run, delay) {
    if (this.#random() * 100 < this.#sim.loss) return;
    const wait = Math.max(0, delay + (this.#random() * 2 - 1) * this.#sim.jitter);
    if (wait === 0) return run();
    const timer = setTimeout(() => { this.#timers.delete(timer); run(); }, wait);
    this.#timers.add(timer);
  }

  #deliver(message) {
    if (message.type === "presence") {
      const known = this.#peers.get(message.from);
      if (known) known.seen = Date.now();
      if (!known || message.rev > known.rev) this.#setPeer(message.from, message.presence, message.rev);
      return;
    }
    for (const handler of this.#topics.get(message.topic) ?? []) handler({ ...this.#sender(message.from), topic: message.topic, data: message.data });
  }

  #sender(peer) {
    const mine = peer === this.peer;
    return { peer, by: null, isMe: mine, sameTab: mine, kind: "viewer", guest: false };
  }

  #setPeer(id, presence, rev) {
    const isNew = !this.#peers.has(id);
    const value = Object.freeze({ ...this.#sender(id), presence: Object.freeze(presence), updatedAt: Date.now() });
    this.#peers.set(id, { value, rev, seen: Date.now() });
    if (isNew) this.#changed.joined.add(id);
    else if (!this.#changed.joined.has(id)) this.#changed.updated.add(id);
    this.#publish();
  }

  #drop(id) {
    const entry = this.#peers.get(id);
    if (!entry) return;
    this.#peers.delete(id);
    this.#changed.updated.delete(id);
    if (!this.#changed.joined.delete(id)) this.#changed.left.set(id, entry.value);
    this.#publish();
  }

  #publish() {
    this.#snapshot = Object.freeze([...this.#peers.values()].map((entry) => entry.value));
    this.#schedule();
  }

  #schedule() {
    if (this.#frame !== null) return;
    this.#frame = true;
    const run = () => {
      this.#frame = null;
      const pick = (ids) => [...ids].map((id) => this.#peers.get(id)?.value).filter(Boolean);
      const change = { peers: this.#snapshot, joined: pick(this.#changed.joined), left: [...this.#changed.left.values()], updated: pick(this.#changed.updated) };
      this.#changed = { joined: new Set(), left: new Map(), updated: new Set() };
      for (const entry of [...this.#peerHandlers]) {
        if (entry.first) { entry.first = false; entry.handler({ peers: this.#snapshot, joined: this.#snapshot, left: [], updated: [] }); }
        else if (change.joined.length || change.left.length || change.updated.length) entry.handler(change);
      }
    };
    if (globalThis.requestAnimationFrame) requestAnimationFrame(run);
    else setTimeout(run, 16);
  }
}
