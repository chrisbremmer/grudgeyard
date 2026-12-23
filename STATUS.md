# Status

**Stage 4: four fighters, 1v1, 2v2 and co-op, built ahead of the group playtest.** The plan was to stop after 1v1 until friends had played it. No friends were available, so the owner chose to carry on. Whether any of it is fun with real people is still unknown. See [the playtest guide](docs/PLAYTEST.md).

## Decisions
- **Name:** Grudgeyard. No matches found on Steam, GitHub or a web search on 2026-12-23. This was not a trademark search.
- **Split authority instead of a full host:** routing every action through one player's browser adds a second network trip.

## Latency targets (round trip between two players' apps)
| Result | Median | p95 | Response |
|---|---|---|---|
| Go | up to 150 ms | up to 220 ms | 250 to 350 ms wind-ups |
| Adapt | up to 300 ms | up to 400 ms | Slower wind-ups and projectiles, generous melee |
| Stop | above | above | Review the options before building online play |

## Measurements
| Date | Setup | Median | p95 | Notes |
|---|---|---|---|---|
| 2026-12-23 | Live artifact, two windows on one computer, about 27 s, build 1 | 100 ms | 192 ms | Not a real test. About 12 updates a second arrived instead of 30. A 2 s gap was probably a hidden window. |
| 2026-12-23 | Live artifact, two visible windows on one computer, 196 s, build 3 | 151 and 163 ms | 229 and 240 ms | 30.3 updates a second sent, 13.9 received. Both pages ran at 30 frames a second, probably Chrome's Energy Saver. No gaps over 500 ms. |
| 2026-12-23 | Same, 122 s, build 4, frame cap off (120 fps) | 100 and 118 ms | 182 and 200 ms | **Go** in both windows. 30.3 sent, 14.5 received. Small and large messages behaved the same. Longest gap 301 ms. Events reached the relay and came back in a median of 33 and 36 ms over 20 tries. |

What this suggests:
- The frame cap was adding delay: the median fell by about a third without it.
- Neither the frame cap nor message size explains the update rate. The likely cause is the live channel passing presence on about 15 times a second. That's an inference, not documented behaviour.
- Waiting for that next batch would account for most of the round trip, because events come back much faster.

## Open problems
- **About 15 updates a second:** design movement smoothing for one update every 70 ms, not every 33 ms. Repeat every cast in several updates.
- **Events may be a faster path for casts,** but only people with Contributor access can send them. Never require them.
- **Not tested yet:** two different networks, and whether guests can use private rooms and events.

## Stage 2: what exists
- Knell: five buttons and one empowered version. Wall slams, breakable walls, pits, permanent floor cracks.
- Old Sack the practice dummy (standing, moving or throwing bricks), and a computer-controlled Knell.
- Nine short lessons that wait for you to do the thing.
- Synthesised sound, cel-shaded Three.js rendering, frame-rate overlay (backquote key).

## Stage 2: how it was checked
- Automated tests cover abilities, slams, pits, blocking, cancelling, input buffering, saving and loading, and 200 bot fights.
- Bot mirror matches: 2,100 fights, each side winning within 2.5 points of half. Median about 14 seconds, but bots never back off, so expect longer rounds from people.
- Played with real mouse and keyboard input in Chromium on an M1 Pro: about 120 fps, slowest frame 16 ms while sparring.
- **Not checked:** feel, sound and fun (needs a person), slower laptops, Safari, Firefox.

## Stage 3: what exists
- **Wick**, a lamplighter who keeps his distance and yanks people into things. Own lessons, look and sounds.
- Best of five: a bell to hold in the middle, a yard that closes in after 40 seconds, and a loser who picks one of three changes from a list of twelve. Cracks, rubble and broken walls carry over between rounds.
- Lobby: who's here, ready up, instant rematch with a fighter swap, and the computer when nobody's around.
- Latency and frame rate on screen during online matches. Backquote shows more.

## Stage 3: how it was checked
- 58 automated tests: full matches over good, measured and bad simulated links, with both sides agreeing on the score, damage and walls; one host per match with four people ready at once; mismatched builds; either player leaving; hidden windows; short and long disconnects; malformed messages.
- Two copies in one browser with 150 ms of round-trip delay and 5% of messages lost: full match, rematch and leaving all worked, at 120 fps on an M1 Pro. The overlay showed a round trip of about 215 ms.
- Bots on a simulated link like the measured one: Knell won 24 of 48 matches against Wick. In mirror matches the host won 129 of 240, which is within chance.
- When an attack looks like a hit on the attacker's screen, the other side agrees about 90% of the time for Knell's melee and 72% for Wick's embers. The rest show as "Dodged".
- **Not checked:** a match on the live page, two different networks, invited guests, sound, Safari, Firefox, slower laptops, and whether any of it is fun.

## Stage 4: what exists
- **Snip**, a tailor who darts through people, and **Mortar**, a bricklayer who builds walls. Own lessons, looks and sounds.
- 2v2 for two to four people, co-op against computers, computers that fill in or take over, names over heads, and watching a teammate once you're down.
- Easy, Normal and Hard computers. Harder ones react faster and plan launches; they don't cheat.
- Settings: every key, sound, screen shake and two team colour sets. Awards and a crown at the end of a match.

## Stage 4: how it was checked
- 88 automated tests, including 2v2 matches with two, three and four people over bad links, people leaving mid-match, and 80 computer 2v2 rounds.
- In a browser with simulated delay (about 200 ms there and back) and 4% of messages lost: four people in 2v2 through a rematch, a guest leaving, the host leaving, Snip against Mortar, and co-op. Every screen agreed on the score and damage.
- All four tutorials finished with real key presses.
- 2v2 held above 100 fps over three rounds on an M1 Pro. The host also ran three computers.
- Balance between computers, share of rounds won, about 48 matches per fighter and level. Expect a few points of noise:

| | Knell | Wick | Snip | Mortar |
|---|---|---|---|---|
| Easy | 53% | 48% | 40% | 59% |
| Normal | 50% | 52% | 49% | 50% |
| Hard | 56% | 49% | 51% | 44% |

- 157 computer 2v2 rounds, played before Snip's last small health increase: half ended within 17 seconds, longest 35.
- **Fixed on the way:** healing from the bell never showed on the other person's screen; Space re-picked a fighter instead of dodging right after choosing one; memory use grew all match; blocking a swing that hit two people crashed the match.
- **Not checked:** 2v2 on the live network, two different networks, invited guests, sound, Safari, Firefox, slower laptops, and fun.

## Known gaps
- People waiting in the lobby can't watch a match in progress.
- If the host leaves, the match ends for everyone.
- Snip is weaker and Mortar stronger at the easiest level, which may be true for beginners too.
- Empty space shows beside the yard when a fight moves to the left or right edge.
- No handicap option yet.

## Next
- Play 2v2 on the live page in several windows, then with friends.
- Run the playtest, with yard changes on and off, and decide what to keep.
- Repeat the latency test with a phone on cellular.
