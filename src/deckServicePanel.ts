import {
  canFuel, canRearm, requestFuel, requestStores, serviceBlock, servicing, stopService, type DeckService, type ServiceBlock,
} from "./deckService";
import { loadouts } from "./missions";
import { FUEL_CAPACITY_KG, type FlightState } from "./simulation";
import type { Stores } from "./stores";

const advice: Record<ServiceBlock, string> = {
  deck: "Taxi to the orange-cornered bay on the bow",
  position: "Taxi to the orange-cornered bay on the bow",
  moving: "Brake to a stop",
  power: "Bring power to idle",
  hook: "Wait for the hook to come up",
};
const fuelLevels = [0.5, 0.75, 1];

/** Service button beside the crew controls and its menu. Shown only while taxiing on the deck. */
export function createDeckServicePanel() {
  let flight: FlightState, stores: Stores, service: DeckService;
  let holding = true;
  const toggle = document.createElement("button");
  toggle.dataset.service = "";
  toggle.textContent = "SERVICE ▾";
  toggle.title = "Refuel and rearm (R)";
  toggle.hidden = true;
  toggle.setAttribute("aria-controls", "deck-service");
  document.querySelector(".crew-panel")!.append(toggle);

  const menu = document.createElement("section");
  menu.id = "deck-service";
  menu.hidden = true;
  menu.setAttribute("aria-label", "Deck service");
  menu.innerHTML = "<header><strong>DECK SERVICE</strong><span></span></header><p></p>";
  const status = menu.querySelector("span")!;
  const levels = menu.querySelector("p")!;
  levels.style.whiteSpace = "pre-line";
  const add = (label: string, action: () => void) => {
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = () => { if (!holding && !button.disabled) action(); button.blur(); };
    menu.append(button);
    return button;
  };
  const fuelButtons = fuelLevels.map(level =>
    add(level === 1 ? "Full fuel" : `Fuel ${level * 100}%`, () => requestFuel(service, flight, level)));
  const storeButtons = loadouts.map(load => add(`${load} bombs`, () => requestStores(service, flight, stores, load)));
  const stop = add("Stop", () => stopService(service));
  stop.dataset.stop = "";
  document.body.append(menu);

  const show = (open: boolean) => {
    menu.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  };
  show(false);
  const others = () => document.querySelector("#nav-menu:not([hidden]), #objectives:not([hidden])");
  toggle.onclick = () => { if (!holding) show(menu.hidden); };
  document.addEventListener("pointerdown", event => {
    if (!menu.hidden && !menu.contains(event.target as Node) && event.target !== toggle) show(false);
  });
  window.addEventListener("keydown", event => {
    if (holding || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.target instanceof HTMLInputElement) return;
    if (event.code === "KeyR" && !toggle.hidden && !others()) toggle.click();
    else if (menu.hidden) return;
    else if (event.code === "Escape") { event.preventDefault(); show(false); }
    else if (/^Digit[1-6]$/.test(event.code)) [...fuelButtons, ...storeButtons][Number(event.code.slice(-1)) - 1].click();
  }, { capture: true });

  const text = (element: HTMLElement, value: string) => { if (element.textContent !== value) element.textContent = value; };
  return (state: FlightState, current: Stores, deck: DeckService, paused: boolean) => {
    flight = state;
    stores = current;
    service = deck;
    holding = paused;
    toggle.hidden = state.carrier?.phase !== "taxi";
    if (!menu.hidden && (toggle.hidden || paused || others())) show(false);
    if (toggle.hidden) return;
    const block = serviceBlock(state);
    const busy = servicing(deck);
    toggle.classList.toggle("lit", !block);
    text(toggle, busy ? "SERVICING ▾" : "SERVICE ▾");
    if (menu.hidden) return;
    text(status, busy ? "IN PROGRESS" : block ? "NOT READY" : "READY");
    text(levels, `Fuel ${Math.round(100 * state.fuelKg / FUEL_CAPACITY_KG)}% · Bombs ${current.remaining}\n` +
      `Ship: ${(deck.fuelStockKg / FUEL_CAPACITY_KG).toFixed(1)} full tanks · ${deck.storeStock} bombs` +
      (block ? `\n${advice[block]}` : ""));
    fuelButtons.forEach((button, i) => {
      button.disabled = !canFuel(deck, state, fuelLevels[i]);
      button.setAttribute("aria-pressed", String(deck.fuelTargetKg === FUEL_CAPACITY_KG * fuelLevels[i]));
    });
    storeButtons.forEach((button, i) => {
      button.disabled = !canRearm(deck, state, current, loadouts[i]);
      button.setAttribute("aria-pressed", String(deck.loadout === loadouts[i]));
    });
    stop.disabled = !busy;
  };
}
