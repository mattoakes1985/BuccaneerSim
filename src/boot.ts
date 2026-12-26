import { setPlan, setWeather } from "./missions";
import "./style.css";
import { needsAreaChoice, showAreaSelect } from "./areaSelect.ts";
import { enableFlightSound } from "./flightAudio";

// Read the scenario only after the chooser sets the URL. Keeping this document
// alive lets the flight use the audio context unlocked by the mission tap.
function loadFlight() {
  void import("./main").catch((error: unknown) => {
    console.error(error);
    document.getElementById("startup")!.textContent = "FLIGHT LOAD FAILED";
  });
}

if (needsAreaChoice()) {
  showAreaSelect((area, plan) => {
    const url = new URL(location.href);
    url.searchParams.set("region", area);
    if (area === "moray") setPlan(url, plan);
    else setWeather(url, plan);
    history.pushState(null, "", url);
    window.addEventListener("popstate", () => location.reload(), { once: true });
    enableFlightSound();
    loadFlight();
  });
} else {
  loadFlight();
}
