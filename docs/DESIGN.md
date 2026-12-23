# Grudgeyard design

## Pillars
1. **Every hit is earned.** WASD movement, mouse aim, short cooldowns, readable wind-ups. No items, mana or creeps.
2. **The arena remembers.** Slam fighters into walls and pits. Damage lasts the whole match, and after each round the losing team picks 1 of 3 arena changes that affect everyone.
3. **Everyone gets a story.** Mixed skill, odd numbers and late arrivals are the normal case.

## Rules of thumb
- Readability beats spectacle.
- Rounds under a minute, hard cap around 90 seconds. Matches under 7 minutes, best of 5.
- At most five buttons per champion, plus one empowered version. Playable on a trackpad.
- Handicaps are visible and controlled by the lobby, never hidden.

## Network model
- Each client owns its own movement and casts.
- Projectiles are computed from cast origin, direction and shared match time.
- The target's client decides whether it was hit. If you dodged on your screen, you dodged.
- Each player's own computer also keeps their health and energy, because it decides what hit them.
- One player hosts: rounds, the score, the bell, the closing line and yard changes. Whoever has the lower id hosts, and that never changes during a match.
- Melee gets the benefit of the doubt: if the attacker saw a clean hit and it was close, it counts. Thrown attacks don't, so a dodge is a dodge.
- Everything travels as presence, because invited viewers may not be able to send events. Each update repeats every event the other side hasn't confirmed.
- If either player can't play (hidden window, lost connection), the fight pauses for both.
- Authority stays swappable, so a server could take over.

## Open questions
- Does a 40-second open yard give rounds the right length for people? Bots finish sooner.
- What is the real round trip between two homes? Wind-ups and projectile speeds depend on it.
- Is the arena-change hook more fun than playing without it? Only a playtest can say.
