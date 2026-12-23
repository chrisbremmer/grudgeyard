// Measures app-to-app round trips over presence, the way the game will send state.
// Every message carries my sequence number and clock, plus an echo of the latest one I saw from each
// peer. When my own number comes back, the elapsed time is a full round trip, waits included.
import { quantile, TARGETS, verdict } from "./stats.js";

const MAX_SAMPLES = 60000;
const isNumber = (value) => typeof value === "number" && Number.isFinite(value);

export class LatencyProbe {
  #now;
  #seq = 0;
  #links = new Map();
  #hidden = false;
  #pauses = 0;
  #ignoreUntil = -Infinity;

  constructor({ now = () => performance.now() } = {}) { this.#now = now; }

  /** Presence fields to send now. Times are whole milliseconds to keep messages small. */
  outgoing() {
    const now = this.#now();
    const echoes = {};
    for (const [peer, link] of this.#links) if (link.lastSeq !== null) echoes[peer] = [link.lastSeq, link.lastClock, Math.round(now - link.lastAt)];
    return { q: [++this.#seq, Math.round(now)], e: echoes, h: [this.#hidden ? 1 : 0, this.#pauses] };
  }

  /**
   * Browsers pause hidden pages, which would look like a bad network, so those samples are skipped.
   * The pause count catches a page that was hidden and shown again before it could say so.
   */
  setHidden(hidden) {
    if (hidden && !this.#hidden) this.#pauses += 1;
    if (this.#hidden && !hidden) this.#ignoreUntil = this.#now() + 1000;
    this.#hidden = hidden;
  }

  receive(peer, presence, me) {
    const [seq, clock] = Array.isArray(presence?.q) ? presence.q : [];
    if (!isNumber(seq) || !isNumber(clock)) return;
    const now = this.#now();
    let link = this.#links.get(peer);
    if (!link) this.#links.set(peer, (link = this.#newLink()));
    if (link.lastSeq !== null && seq <= link.lastSeq) return;

    const [hidden, pauses] = Array.isArray(presence.h) ? presence.h : [0, 0];
    // Messages switch between small and large, to show whether size costs anything.
    const size = presence.z === 1 ? "large" : "small";
    const bucket = link.sizes[size];
    const paused = this.#hidden || hidden === 1 || pauses !== (link.pauses ?? pauses) || now < this.#ignoreUntil;
    link.pauses = pauses;
    if (paused) link.ignoreUntil = now + 1000;
    link.paused = paused || now < link.ignoreUntil;
    if (!link.paused) {
      if (link.activeAt !== null) {
        const gap = now - link.activeAt;
        link.activeMs += gap;
        link.sent += seq - link.lastSeq;
        link.received += 1;
        if (link.size === size) { bucket.received += 1; bucket.ms += gap; }
        link.longestGap = Math.max(link.longestGap, gap);
        if (gap > TARGETS.stallMs) link.stalls += 1;
      }
      link.activeAt = now;
    } else {
      link.activeAt = null;
    }

    const echo = me && Array.isArray(presence.e?.[me]) ? presence.e[me] : null;
    if (echo && echo.every(isNumber) && echo[0] > link.lastEcho && echo[0] <= this.#seq) {
      link.lastEcho = echo[0];
      const roundTrip = now - echo[1];
      if (!link.paused && roundTrip >= 0) {
        if (link.samples.length < MAX_SAMPLES) { link.samples.push(roundTrip); bucket.samples.push(roundTrip); }
        link.recent = roundTrip;
      }
    }
    Object.assign(link, { lastSeq: seq, lastClock: clock, lastAt: now, size });
  }

  forget(peer) { this.#links.delete(peer); }

  reset() {
    for (const [peer, link] of this.#links) {
      const { lastSeq, lastClock, lastAt, lastEcho, pauses } = link;
      this.#links.set(peer, { ...this.#newLink(), lastSeq, lastClock, lastAt, lastEcho, pauses });
    }
  }

  summary(peer) {
    const link = this.#links.get(peer);
    if (!link) return null;
    const seconds = link.activeMs / 1000;
    const result = {
      samples: link.samples.length,
      seconds,
      recent: link.recent,
      median: quantile(link.samples, 0.5),
      p95: quantile(link.samples, 0.95),
      p99: quantile(link.samples, 0.99),
      longestGap: link.longestGap,
      stalls: link.stalls,
      rate: seconds > 0 ? link.received / seconds : 0,
      sentRate: seconds > 0 ? link.sent / seconds : 0,
      sizes: Object.fromEntries(Object.entries(link.sizes).map(([name, { received, ms, samples }]) =>
        [name, { rate: ms > 0 ? (received * 1000) / ms : 0, median: quantile(samples, 0.5) }])),
      paused: link.paused || (link.lastAt !== null && this.#hidden),
    };
    return { ...result, verdict: verdict(result) };
  }

  #newLink() {
    const bucket = () => ({ received: 0, ms: 0, samples: [] });
    return { size: null, sizes: { small: bucket(), large: bucket() }, lastSeq: null, lastClock: 0, lastAt: null, lastEcho: 0, samples: [], recent: null, activeAt: null, activeMs: 0, received: 0, sent: 0, pauses: null, longestGap: 0, stalls: 0, paused: false, ignoreUntil: -Infinity };
  }
}
