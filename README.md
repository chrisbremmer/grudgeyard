# Grudgeyard

A multiplayer arena brawler for you and your friends, played in the browser. Every ability is aimed, every round is short, and the arena remembers: walls crack and break, pits open up, and the damage stays for the whole match.

![Round three on both players' screens: walls down, cracks everywhere, and two new walls the loser chose](docs/images/round-three.png)

![Knell launches a practice dummy straight through the yard wall](docs/images/wall-smash.png)

![Round three of a 2v2: broken walls, cracks everywhere and a wall Mortar just built](docs/images/two-against-two.png)

**Status:** early development. Four fighters, online 1v1 and 2v2, co-op against computers, and three computer difficulty levels. No group playtest yet. See [STATUS.md](STATUS.md).

## Fighters

| Key | Knell, launches people | Wick, yanks people | Snip, flips people behind | Mortar, builds walls |
|---|---|---|---|---|
| Click, or hold | Toll: swing the bell | Ember: throw fire | Nip: quick cuts | Rubble: throw bricks, best up close |
| Right click or F | Ring Out: charge and launch | Yank: hook and pull past you | Cross Stitch: dart through and flip | Shove: a wave that pushes into walls |
| Space | Heave: leap | Flicker: dart away | Slip: short, quick dodge | Barrow: hop away |
| E or Shift | Brace: block and throw back | Flare: blast away anyone close | Riposte: block and throw back | Raise: build a wall |
| Q (half energy) | Smash Out | Long Yank | Run Through | Landslide |
| R (full energy) | Last Call: a giant bell | Wildfire: a line of explosions | Ribbons: spin | Boxed In: drop four walls around someone |

Move with W A S D and aim with the mouse. Q always sends people straight through a wall. C cancels a wind-up. Every key can be changed in **Settings**. The backquote key shows frame rate and connection details.

## Ways to play

- **1 against 1**, online or against the computer.
- **2 against 2** with two to four people. Computers fill empty places, and take over if someone leaves.
- **Together against computers**: two people on the same side.

First to three rounds. After each round, the losing side changes the yard for everyone.

## Run it locally

You need Node 22 or later. There is no build step and nothing to install.

```bash
npm start
```

Open http://localhost:4173 to play.

To play every side of an online match, open http://localhost:4173/tools/side-by-side.html. Two players share one window (or add `?players=4`) and connect through a local stand-in for the live network. Add `?delay=75&jitter=20&loss=5` to simulate a worse connection, or `?page=latency` for the latency test.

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
