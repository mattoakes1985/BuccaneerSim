import { setPlan } from "./missions";
import "./style.css";
import { needsAreaChoice, showAreaSelect } from "./areaSelect.ts";
import { enableFlightSound } from "./flightAudio";
import { beginIosSession, isIosDevice, lastIosInterruption } from "./iosSession";

// Read the scenario only after the chooser sets the URL. Keeping this document
// alive lets the flight use the audio context unlocked by the mission tap.
function loadFlight() {
  const markIosStage = isIosDevice(navigator) ? beginIosSession(window) : undefined;
  void import("./main").then(({ start }) => start(markIosStage)).catch((error: unknown) => {
    console.error(error);
    document.getElementById("startup")!.textContent = "FLIGHT LOAD FAILED";
  });
}

if (new URLSearchParams(location.search).has("ios-report")) {
  const report = document.getElementById("startup")!;
  let interrupted: string | null = null;
  try { interrupted = lastIosInterruption(sessionStorage); } catch {}
  report.textContent = interrupted ? `Last recorded iPhone session: ${interrupted}` : "No iPhone session record in this tab.";
} else if (needsAreaChoice()) {
  showAreaSelect((area, plan) => {
    const url = new URL(location.href);
    url.searchParams.delete("briefing");
    url.searchParams.set("region", area);
    setPlan(url, plan);
    history.pushState(null, "", url);
    window.addEventListener("popstate", () => location.reload(), { once: true });
    enableFlightSound();
    loadFlight();
  });
} else {
  loadFlight();
}
