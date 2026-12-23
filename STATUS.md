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

Build 2 ignores short hides and reports updates sent and received separately. It has only been confirmed to load and connect on the live network.

## Open problems
- **Low update rate:** find out whether 12 a second was window throttling or the live network. If it's the network, movement needs more smoothing and state must be sent less often.
- **Guests:** check whether they can use private rooms and events. The test reports both.

## Next
- Run the latency test between two homes for 3 minutes. Online play waits for the result.
- Stage 2: one champion against a dummy, with wall slams and pits.
