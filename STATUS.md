# Status

**Stage 1: repo and latency test**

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

These are pessimistic if the frame cap is the cause, because updates arrive at most once per frame. A single event reached the relay and came back in 48 and 118 ms.

## Open problems
- **Low update rate:** build 4 compares small and large messages and warns when the browser is capped. If neither explains the loss, movement needs more smoothing and state must be sent less often.
- **Guests:** check whether they can use private rooms and events. The test reports both.

## Next
- Run build 4 with Energy Saver off, then between two different networks. Online play waits for the result.
- Stage 2: one champion against a dummy, with wall slams and pits.
