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
None yet.

## Next
- Publish the latency test and run it between two homes.
