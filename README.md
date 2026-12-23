# Grudgeyard

A multiplayer arena brawler for you and your friends, played in the browser. Every ability is aimed, every round is short, and the arena remembers: walls crack and break, pits open up, and the damage stays for the whole match.

![Knell launches a practice dummy straight through the yard wall](docs/images/wall-smash.png)

**Status:** early development. You can play one fighter, Knell, against a practice dummy or a computer opponent. Online play comes next. See [STATUS.md](STATUS.md).

## Controls

| Input | What Knell does |
|---|---|
| W A S D | Move |
| Mouse | Aim |
| Click, or hold | Toll: swing the bell |
| Right click or F | Ring Out: charge and launch someone |
| Space | Heave: leap, untouchable in the air |
| E or Shift | Brace: block a hit and throw it back |
| Q (half energy) | Smash Out: launch someone through a wall |
| R (full energy) | Last Call: drop a giant bell |
| C | Cancel a wind-up |
| ` | Show frame rate |

## Run it locally

You need Node 22 or later. There is no build step and nothing to install.

```bash
npm start
```

Open http://localhost:4173 to play.

The latency test is at http://localhost:4173/latency.html, and http://localhost:4173/tools/side-by-side.html shows it with two players in one window. They connect to each other through a local stand-in for the live network. Add `?delay=80&jitter=20&loss=5` to simulate a worse connection.

## Test

```bash
npm test
```

## More

- [Design](docs/DESIGN.md): what the game is and why
- [Credits](CREDITS.md): every library, font and asset, with its license

## License

Copyright © 2026 Chris Bremmer. All rights reserved. The source is public to read, but no license is granted to use, copy, modify or distribute it.
