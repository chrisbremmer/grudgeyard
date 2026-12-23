// The panel for choosing a fighter, seeing who's here, and starting a match.
import { CHAMPIONS, PLAYABLE } from "../sim/champions.js";
import { MODES } from "../net/lobby.js";
const $ = (id) => document.getElementById(id);

/** Fill every fighter chooser on the page. Ones marked data-brief leave out what each fighter does. */
export function fillChoosers() {
  for (const group of document.querySelectorAll(".fighters")) group.replaceChildren(...PLAYABLE.map((id) => {
    const button = document.createElement("button"), name = document.createElement("b"), job = document.createElement("span");
    button.type = "button"; button.dataset.fighter = id; button.setAttribute("role", "radio"); name.textContent = CHAMPIONS[id].name; job.textContent = CHAMPIONS[id].job;
    button.append(name, ...("brief" in group.dataset ? [] : [job])); return button;
  }));
}

export class LobbyPanel {
  constructor() { this.drawn = ""; }
  /** state: "connecting", "slow", "off" or "live". */
  draw({ state, people = [], ready, mode, startsIn = null }) {
    const key = JSON.stringify([state, people, ready, mode, startsIn]);
    if (key === this.drawn) return;
    this.drawn = key;
    const playable = people.filter((p) => !p.wrongBuild), elsewhere = playable.find((p) => p.ready && p.mode !== mode), match = playable.some((p) => p.ready && p.mode === mode);
    $("solo").textContent = mode === "duel" ? "Play the computer" : "Play with computers";
    $("live").textContent = state === "connecting" ? "Connecting"
      : state === "slow" ? "Still connecting. Check that you're signed in to Claude and were invited to this page."
      : state === "off" ? "Live play isn't available here. You and your friend both need to be signed in to Claude and invited to this page by its owner. You can still play the computer."
      : !people.length ? "Nobody else is here. Send a friend an invitation from the Share menu, and they'll appear here."
      : startsIn !== null ? `Starting in ${startsIn}. Computers fill any empty places.`
      : elsewhere && !match ? `${elsewhere.name} is ready for "${MODES[elsewhere.mode]}". Choose the same match to play them.`
      : ready ? (playable.some((p) => p.busy) && !playable.some((p) => p.ready) ? "You're next when their match ends." : "Waiting for someone else to be ready.")
      : mode === "pairs" ? "The match starts when four people are ready, or a few seconds after two are." : "The match starts when two people are ready.";
    $("ready").hidden = state !== "live";
    $("ready").textContent = ready ? "Ready. Click to cancel" : "I'm ready"; $("ready").setAttribute("aria-pressed", String(!!ready));
    $("people").replaceChildren(...people.map((p) => {
      const li = document.createElement("li"), who = document.createElement("b"), what = document.createElement("span");
      who.textContent = p.mine ? `${p.name} (you, elsewhere)` : p.name;
      what.textContent = p.wrongBuild ? "Needs to reload" : p.busy ? "In a match" : p.hidden ? "Away" : p.ready ? `Ready, ${CHAMPIONS[p.champion].name}` : CHAMPIONS[p.champion].name;
      li.classList.toggle("ready", p.ready && !p.wrongBuild); li.append(who, what);
      return li;
    }));
  }
}
