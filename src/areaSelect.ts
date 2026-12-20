/** Mission-area chooser. Shown when the URL names no region; choosing one sets `?region=<id>`. */
import { PLANNED_REGIONS, REGION_LIST } from "./regions.ts";

const STORAGE_KEY = "buccaneer-area";

const remembered = (): string | null => {
  try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
};

/** True when no region or benchmark is requested, so the player should choose. */
export const needsAreaChoice = (): boolean => {
  const params = new URLSearchParams(window.location.search);
  return !params.has("region") && !params.has("base") && !params.has("bench");
};

function choose(id: string): void {
  try { localStorage.setItem(STORAGE_KEY, id); } catch { /* storage unavailable: choice still applies */ }
  const url = new URL(window.location.href);
  url.searchParams.set("region", id === "carrier" ? "moray" : id);
  if (id === "carrier") url.searchParams.set("carrier", "deck");
  history.pushState(null, "", url);
  // Back returns to the chooser and releases the current scene.
  window.addEventListener("popstate", () => location.reload(), { once: true });
}

export function showAreaSelect(onSelect: () => void): void {
  const last = remembered();
  const overlay = document.createElement("div");
  overlay.className = "area-select";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Choose mission area");
  const heading = document.createElement("h2");
  heading.textContent = "CHOOSE MISSION AREA";
  const list = document.createElement("div");
  list.className = "area-select__list";
  const options = [...REGION_LIST, { id: "carrier", label: "HMS ARK ROYAL",
    blurb: "Moving carrier off Moray. Launch from the bow or select Final to practise catching a wire on the angled deck." }];
  function launch(id: string) {
    choose(id);
    window.removeEventListener("keydown", shortcut);
    overlay.remove();
    onSelect();
  }
  options.forEach((region, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "area-select__card" + (region.id === last ? " is-last" : "");
    button.innerHTML = `<span class="area-select__key">${index + 1}</span><strong></strong><span class="area-select__blurb"></span>`;
    button.querySelector("strong")!.textContent = region.label;
    button.querySelector(".area-select__blurb")!.textContent = region.blurb;
    button.addEventListener("click", () => launch(region.id));
    list.append(button);
  });
  for (const planned of PLANNED_REGIONS) {
    const card = document.createElement("div");
    card.className = "area-select__card is-planned";
    card.innerHTML = `<strong></strong><span class="area-select__blurb"></span>`;
    card.querySelector("strong")!.textContent = planned.label;
    card.querySelector(".area-select__blurb")!.textContent = planned.blurb;
    list.append(card);
  }
  overlay.append(heading, list);
  document.body.append(overlay);
  function shortcut(event: KeyboardEvent) {
    const region = options[Number(event.key) - 1];
    if (region && !event.repeat) launch(region.id);
  }
  window.addEventListener("keydown", shortcut);
  overlay.querySelector<HTMLElement>(".is-last, .area-select__card:not(.is-planned)")?.focus();
}
