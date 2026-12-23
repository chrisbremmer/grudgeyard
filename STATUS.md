# Status

**Stage 2: one champion against a dummy, playable.** Needs a human to judge feel and sound. Stage 1's latency test passed on one computer; two networks still to check.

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

## Known gaps
- Keys can't be changed in the game yet. The bindings are already data in `src/input/controls.js`.
- Empty space shows beside the yard when a fight moves to the left or right edge.

## Next
- Get feedback on feel and sound before adding a second champion.
- Repeat the latency test with a phone on cellular.
- Stage 3: online 1v1 with a second champion and arena changes between rounds.
