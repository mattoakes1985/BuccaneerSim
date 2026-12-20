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
  showAreaSelect(() => {
    enableFlightSound();
    loadFlight();
  });
} else {
  loadFlight();
}
