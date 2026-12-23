// Fighters as data. Times are seconds, distances metres, speeds metres per second.
// `kind` picks the behaviour in behaviours.js.

export const CHAMPIONS = {
  knell: {
    name: "Knell", hp: 150, speed: 6.4, radius: 0.6,
    slots: { primary: "toll", secondary: "ringOut", power: "smashOut", dash: "heave", guard: "brace", ultimate: "lastCall" },
    abilities: {
      toll: { name: "Toll", kind: "arc", windup: 0.25, active: 0.06, recover: 0.2, cooldown: 0, move: 0.7, range: 2.8, arc: 2.1, damage: 9, knock: 5, energy: 12, freeze: 0.06 },
      ringOut: { name: "Ring Out", kind: "charge", windup: 0.32, active: 0.2, recover: 0.26, cooldown: 5, move: 0.45, speed: 17, reach: 1.9, damage: 8, launch: 22, wallPower: 1, energy: 12, freeze: 0.1 },
      smashOut: { name: "Smash Out", kind: "charge", windup: 0.35, active: 0.24, recover: 0.3, cooldown: 1, cost: 50, move: 0.45, speed: 20, reach: 2.1, damage: 14, launch: 32, wallPower: 3, energy: 0, freeze: 0.15 },
      heave: { name: "Heave", kind: "leap", windup: 0.08, active: 0.42, recover: 0.12, cooldown: 7, move: 0.3, range: 6.5, radius: 2, damage: 6, knock: 7, energy: 8, freeze: 0.05 },
      brace: { name: "Brace", kind: "brace", windup: 0, active: 0.75, recover: 0.2, cooldown: 7, move: 0.3, radius: 4.5, damage: 6, launch: 18, wallPower: 1, energy: 20, freeze: 0.12 },
      lastCall: { name: "Last Call", kind: "bellDrop", windup: 0.45, active: 0.05, recover: 0.3, cooldown: 1, cost: 100, move: 0.25, range: 8, fuse: 0.75, radius: 3.1, damage: 24, launch: 24, wallPower: 2, energy: 0, freeze: 0.16 },
    },
  },
  wick: {
    name: "Wick", hp: 125, speed: 6.9, radius: 0.55,
    slots: { primary: "ember", secondary: "yank", power: "longYank", dash: "flicker", guard: "flare", ultimate: "wildfire" },
    abilities: {
      ember: { name: "Ember", kind: "throw", look: "ember", windup: 0.25, active: 0.04, recover: 0.24, cooldown: 0, move: 0.75, speed: 19, size: 0.4, range: 10.5, damage: 7, knock: 3, energy: 9, freeze: 0.04 },
      yank: { name: "Yank", kind: "throw", look: "hook", pull: true, windup: 0.35, active: 0.05, recover: 0.3, cooldown: 6, move: 0.4, speed: 23, size: 0.5, range: 9.5, damage: 8, launch: 21, wallPower: 1, energy: 12, freeze: 0.1 },
      longYank: { name: "Long Yank", kind: "throw", look: "hook", pull: true, through: true, windup: 0.38, active: 0.05, recover: 0.32, cooldown: 1, cost: 50, move: 0.4, speed: 27, size: 0.6, range: 13, damage: 13, launch: 31, wallPower: 3, energy: 0, freeze: 0.14 },
      flicker: { name: "Flicker", kind: "leap", height: 0.35, windup: 0.05, active: 0.17, recover: 0.08, cooldown: 5.5, move: 0.5, range: 4.6, radius: 0, damage: 0, knock: 0, energy: 0, freeze: 0 },
      flare: { name: "Flare", kind: "flare", windup: 0.16, active: 0.06, recover: 0.24, cooldown: 8, move: 0.4, radius: 2.3, damage: 5, launch: 16, wallPower: 1, energy: 8, freeze: 0.09 },
      wildfire: { name: "Wildfire", kind: "fireLine", look: "fire", windup: 0.45, active: 0.05, recover: 0.35, cooldown: 1, cost: 100, move: 0.25, range: 11, steps: 5, gap: 2.1, every: 0.11, fuse: 0.5, radius: 1.75, damage: 24, launch: 21, wallPower: 2, energy: 0, freeze: 0.13 },
    },
  },
  dummy: {
    name: "Old Sack", hp: 100, speed: 3, radius: 0.6,
    slots: { primary: "brick" },
    abilities: {
      brick: { name: "Brick", kind: "throw", windup: 0.65, active: 0.05, recover: 0.4, cooldown: 2, move: 0, speed: 12, size: 0.35, range: 20, damage: 9, knock: 6, energy: 0, freeze: 0.05 },
    },
  },
};

/** Champions people can pick. */
export const PLAYABLE = ["knell", "wick"];
export const championOf = (f) => CHAMPIONS[f.champion];
export const abilityOf = (f) => (f.act ? championOf(f).abilities[f.act.id] : null);
