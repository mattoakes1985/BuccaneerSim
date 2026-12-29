import { test } from "node:test";
import assert from "node:assert/strict";
import { morayRadioStations, radioStation, transmissionCaption } from "./radioStations.ts";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
test("station identities and voice assignments are unique",()=>{
  for(const key of ["id","voiceId","callsign"] as const) assert.equal(new Set(morayRadioStations.map(s=>s[key])).size,morayRadioStations.length);
});
test("each friendly patrol has a stable radio identity",()=>{
  for(const aircraft of createMorayAirTraffic().filter(a=>!a.unidentified)) assert.equal(radioStation(aircraft.id)?.role,"aircraft");
});
test("transmission captions identify the speaker",()=>{
  assert.equal(transmissionCaption({stationId:"moray-radar",recipientId:"aircraft:player",text:"Contact reported",simulationTime:10}),"Moray Radar: Contact reported");
});
