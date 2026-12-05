import { JSBSimSdk } from "@0x62/jsbsim-wasm";
import { wasmBinaryUrl, wasmModuleUrl } from "@0x62/jsbsim-wasm/wasm";

export interface JsbsimProbeResult {
  loaded: boolean;
  initialized: boolean;
  completedSteps: number;
  simulationSeconds: number;
  altitudeFeet: number;
  verticalSpeedFeetPerSecond: number;
}

// This is an original, deliberately non-aircraft test vehicle. It validates
// WASM/VFS/integration behaviour only; it is not a flight-model asset.
const probeAircraftXml = `<?xml version="1.0"?>
<fdm_config name="Browser FDM integrity probe" version="2.0" release="PRODUCTION">
  <metrics>
    <wingarea unit="FT2">0.12</wingarea>
    <wingspan unit="FT">0.30</wingspan>
    <chord unit="FT">2.80</chord>
    <htailarea unit="FT2">0</htailarea>
    <htailarm unit="FT">0</htailarm>
    <vtailarea unit="FT2">0</vtailarea>
    <vtailarm unit="FT">0</vtailarm>
    <location name="AERORP" unit="IN"><x>0</x><y>0</y><z>0</z></location>
    <location name="EYEPOINT" unit="IN"><x>0</x><y>0</y><z>0</z></location>
    <location name="VRP" unit="IN"><x>0</x><y>0</y><z>0</z></location>
  </metrics>
  <mass_balance>
    <ixx unit="SLUG*FT2">0.02</ixx><iyy unit="SLUG*FT2">0.08</iyy><izz unit="SLUG*FT2">0.08</izz>
    <emptywt unit="LBS">4.5</emptywt>
    <location name="CG" unit="IN"><x>0</x><y>0</y><z>0</z></location>
  </mass_balance>
  <ground_reactions>
    <contact type="BOGEY" name="TEST_STAND">
      <location unit="IN"><x>0</x><y>0</y><z>0</z></location>
      <static_friction>0</static_friction><dynamic_friction>0</dynamic_friction><rolling_friction>0</rolling_friction>
      <spring_coeff unit="LBS/FT">900</spring_coeff><damping_coeff unit="LBS/FT/SEC">240</damping_coeff>
      <max_steer unit="DEG">0</max_steer><brake_group>NONE</brake_group><retractable>0</retractable>
    </contact>
  </ground_reactions>
  <external_reactions>
    <property>propulsion/probe-thrust-lbf</property>
    <force name="probe-thrust" frame="INERTIAL">
      <function><property>propulsion/probe-thrust-lbf</property></function>
      <location unit="FT"><x>0</x><y>0</y><z>0</z></location>
      <direction><x>0</x><y>0</y><z>-1</z></direction>
    </force>
  </external_reactions>
  <propulsion/>
  <aerodynamics>
    <axis name="DRAG">
      <function name="aero/coefficient/CD">
        <product><property>aero/qbar-psf</property><property>metrics/Sw-sqft</property><value>0.55</value></product>
      </function>
    </axis>
  </aerodynamics>
</fdm_config>`;

const probeInitialConditionsXml = `<?xml version="1.0"?>
<initialize name="probe-start">
  <ubody unit="FT/SEC">0</ubody><vbody unit="FT/SEC">0</vbody><wbody unit="FT/SEC">0</wbody>
  <latitude unit="DEG">47</latitude><longitude unit="DEG">-122</longitude>
  <phi unit="DEG">0</phi><theta unit="DEG">0</theta><psi unit="DEG">0</psi><altitude unit="FT">4</altitude>
</initialize>`;

const probeScriptXml = `<?xml version="1.0"?>
<runscript name="browser FDM integrity probe">
  <use aircraft="integrity_probe" initialize="probe-start"/>
  <run start="0" end="10" dt="0.008333333333333333"/>
</runscript>`;

export async function runJsbsimProbe(): Promise<JsbsimProbeResult> {
  const sdk = await JSBSimSdk.create({
    moduleUrl: wasmModuleUrl,
    wasmUrl: wasmBinaryUrl,
    log: { console: false, stripAnsi: true },
  });

  try {
    sdk.configurePaths({
      rootDir: "/runtime",
      aircraftPath: "aircraft",
      enginePath: "engine",
      systemsPath: "systems",
      outputPath: "output",
    });
    sdk.writeDataFile("aircraft/integrity_probe/integrity_probe.xml", probeAircraftXml);
    sdk.writeDataFile("aircraft/integrity_probe/probe-start.xml", probeInitialConditionsXml);
    sdk.writeDataFile("scripts/integrity-probe.xml", probeScriptXml);

    const loaded = sdk.loadScript("scripts/integrity-probe.xml");
    if (!loaded) throw new Error("JSBSim probe configuration did not load.");

    const initialized = sdk.runIc();
    if (!initialized) throw new Error("JSBSim probe initial conditions did not initialise.");

    sdk.setPropertyValue("propulsion/probe-thrust-lbf", 24);
    let completedSteps = 0;
    for (; completedSteps < 120; completedSteps += 1) {
      if (!sdk.run()) break;
    }

    return {
      loaded,
      initialized,
      completedSteps,
      simulationSeconds: sdk.getSimTime(),
      altitudeFeet: sdk.getPropertyValue("position/h-sl-ft"),
      verticalSpeedFeetPerSecond: sdk.getPropertyValue("velocities/h-dot-fps"),
    };
  } finally {
    sdk.destroy();
  }
}
