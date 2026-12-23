# Grudgeyard

A multiplayer arena brawler for you and your friends, played in the browser. Every ability is aimed, every round is short, and the arena remembers: walls crack and break, pits open up, and the damage stays for the whole match.

**Status:** early development. The first milestone is a latency test, which decides how the combat gets built. See [STATUS.md](STATUS.md).

## Run it locally

You need Node 22 or later. There is no build step and nothing to install.

```bash
npm start
```

Open http://localhost:4173/tools/side-by-side.html to see two players in one window. They connect to each other through a local stand-in for the live network. Add `?delay=80&jitter=20&loss=5` to simulate a worse connection.

## Test

```bash
npm test
```

## More

- [Design](docs/DESIGN.md): what the game is and why
- [Credits](CREDITS.md): every library, font and asset, with its license

## License

Copyright © 2026 Chris Bremmer. All rights reserved. The source is public to read, but no license is granted to use, copy, modify or distribute it.
