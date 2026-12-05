import { runJsbsimProbe } from "./jsbsimProbe";

const output = document.querySelector<HTMLElement>("#probe-output");

if (!output) throw new Error("JSBSim probe output container is missing.");

output.textContent = "Loading JSBSim WebAssembly…";

void runJsbsimProbe()
  .then((result) => {
    output.textContent = JSON.stringify({
      status: "pass",
      ...result,
      altitudeFeet: Number(result.altitudeFeet.toFixed(2)),
      verticalSpeedFeetPerSecond: Number(result.verticalSpeedFeetPerSecond.toFixed(2)),
    }, null, 2);
  })
  .catch((error: unknown) => {
    output.textContent = `FAILED\n${error instanceof Error ? error.message : String(error)}`;
  });
