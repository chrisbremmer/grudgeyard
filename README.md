# Grudgeyard

A multiplayer arena brawler for you and your friends, played in the browser. Every ability is aimed, every round is short, and the arena remembers: walls crack and break, pits open up, and the damage stays for the whole match.

![Round three on both players' screens: walls down, cracks everywhere, and two new walls the loser chose](docs/images/round-three.png)

![Knell launches a practice dummy straight through the yard wall](docs/images/wall-smash.png)

**Status:** early development. Two fighters, online 1v1 over five rounds, and a computer opponent. It hasn't been playtested yet. See [STATUS.md](STATUS.md).

## Controls

| Input | Knell | Wick |
|---|---|---|
| W A S D, mouse | Move and aim | Move and aim |
| Click, or hold | Toll: swing the bell | Ember: throw fire |
| Right click or F | Ring Out: charge and launch someone | Yank: hook someone and pull them past you |
| Space | Heave: leap, untouchable in the air | Flicker: dart away |
| E or Shift | Brace: block a hit and throw it back | Flare: blast away anyone close |
| Q (half energy) | Smash Out: launch someone through a wall | Long Yank: pull someone through a wall |
| R (full energy) | Last Call: drop a giant bell | Wildfire: a line of explosions |

C cancels a wind-up. The backquote key shows frame rate and connection details.

## Run it locally

You need Node 22 or later. There is no build step and nothing to install.

```bash
npm start
```

Open http://localhost:4173 to play.

To play both sides of an online match, open http://localhost:4173/tools/side-by-side.html. Two players share one window and connect through a local stand-in for the live network. Add `?delay=75&jitter=20&loss=5` to simulate a worse connection, or `?page=latency` for the latency test.

## Test

```bash
npm test
```

## More

- [Design](docs/DESIGN.md): what the game is and why
- [Playtest guide](docs/PLAYTEST.md): how to find out if it's fun
- [Credits](CREDITS.md): every library, font and asset, with its license

## License

Copyright © 2026 Chris Bremmer. All rights reserved. The source is public to read, but no license is granted to use, copy, modify or distribute it.
