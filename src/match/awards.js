// Three silly awards for the end of a match, picked from what actually happened.
// Each has a number, how big it must be to count, and a line. The furthest over its mark wins.
const AWARDS = [
  { title: "Demolition crew", of: (s) => s.walls, from: 2, line: (n) => `Broke ${n} walls` },
  { title: "Pest control", of: (s) => s.drops, from: 2, line: (n) => `Dropped people into pits ${n} times` },
  { title: "Mind the gap", of: (s) => s.fallen, from: 2, line: (n) => `Fell in ${n} times` },
  { title: "Return to sender", of: (s) => s.blocks, from: 2, line: (n) => `Blocked ${n} hits` },
  { title: "Swinging at ghosts", of: (s) => s.casts - s.hits, from: 14, line: (n) => `Missed about ${n} times` },
  { title: "Bell hog", of: (s) => s.bells, from: 2, line: (n) => `Rang the bell ${n} times` },
  { title: "Slightly toasted", of: (s) => s.burnt, from: 10, line: (n) => `Took ${n} burn damage` },
  { title: "Wall inspector", of: (s) => s.slammed, from: 4, line: (n) => `Met ${n} walls face first` },
  { title: "Glutton for punishment", of: (s) => s.taken, from: 420, line: (n) => `Took ${n} damage and kept coming back` },
  { title: "Bricklayer's nightmare", of: (s) => s.slams, from: 6, line: (n) => `Slammed people into walls ${n} times` },
  { title: "Heavy hitter", of: (s) => s.damage, from: 420, line: (n) => `Dealt ${n} damage` },
];

/** Up to three awards, never two of the same kind, shared out as widely as possible. */
export function awards(players, stats) {
  const found = AWARDS.flatMap(({ title, of, from, line }) => {
    const best = Math.max(...stats.map(of)), who = stats.findIndex((s) => of(s) === best);
    return best >= from ? [{ who, name: players[who].name, title, line: line(best), size: best / from }] : [];
  }).sort((a, b) => b.size - a.size);
  const out = [];
  while (out.length < 3 && found.length) {
    const had = (a) => out.filter((o) => o.who === a.who).length, least = Math.min(...found.map(had));
    out.push(...found.splice(found.findIndex((a) => had(a) === least), 1));
  }
  return out;
}

/** The seat of whoever did most to win, who wears the crown in the next match. */
export function best(bout) {
  const worth = (s) => s.damage + s.knockouts * 40 + s.bells * 20;
  let top = -1;
  bout.players.forEach((p, i) => { if ((p.side === bout.side) === bout.won && (top < 0 || worth(bout.stats[i]) > worth(bout.stats[top]))) top = i; });
  return top;
}
