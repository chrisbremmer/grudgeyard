// Two copies of the game joined by a pretend network, in fast-forward. The network passes on the latest
// message from each side about 15 times a second, like the live channel, then delays or drops it.
import { Bout } from "../../src/match/bout.js";
import { brainFor } from "../../src/sim/brains.js";

export function twoComputers({ seed = 1, champions = ["knell", "wick"], delay = 45, jitter = 15, loss = 0.05, changesOn = true, skill = 0.6, brains = null, relay = 67 } = {}) {
  let rng = seed * 48271 % 2147483647;
  const random = () => (rng = rng * 48271 % 2147483647) / 2147483647;
  const players = champions.map((champion, i) => ({ name: `Bot ${i}`, champion }));
  const sides = [0, 1].map((me) => new Bout({ id: `t${seed}`, me, players, host: me === 0, changesOn, seed }));
  const links = [0, 1].map(() => ({ offered: null, next: random() * relay, flying: [], biggest: 0 }));
  const log = [[], []];
  let now = 0;
  const net = { delay, jitter, loss, cut: false };
  return {
    sides, links, log, net, random, get now() { return now; },
    run(seconds, { until = () => false, input = null } = {}) {
      for (const end = now + seconds * 1000; now < end;) {
        now += 1000 / 60;
        sides.forEach((side, i) => {
          const w = side.world, f = side.mine;
          if (side.m.phase === "pick" && side.m.chooser === i && side.m.t > 1) side.choose(1);
          const move = input?.(side, i, now) ?? (brains?.[i] ?? brainFor(f))(w, f, skill);
          log[i].push(...side.tick(move).map((e) => ({ ...e, at: now, round: side.m.round })));
          const link = links[i];
          if (Math.round(now * 0.06) % 2 === 0) { link.offered = JSON.stringify(side.message()); link.biggest = Math.max(link.biggest, link.offered.length); }
          if (now >= link.next) {
            link.next += relay;
            if (link.offered && !net.cut && random() >= net.loss) link.flying.push([now + net.delay + (random() * 2 - 1) * net.jitter, link.offered]);
            link.offered = null;
          }
        });
        links.forEach((link, i) => { link.flying = link.flying.filter(([when, text]) => { if (when > now) return true; sides[1 - i].receive(JSON.parse(text), now); return false; }); });
        if (until(sides)) return true;
      }
      return false;
    },
  };
}
