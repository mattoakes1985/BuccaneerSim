import { test } from "node:test";
import assert from "node:assert/strict";
import { radarPicture } from "./radarPicture.ts";
import type { RadarTrack } from "./radarSensor.ts";
const site = { north: 0, east: 0, altitude: 35 }, NM = 1852;
const track = (id: string, north: number, east: number, more: Partial<RadarTrack> = {}): RadarTrack => ({ id, north, east, altitude: 900, northMps: 0, eastMps: 0, seenAt: 100, live: true, ...more });
const picture = (...tracks: RadarTrack[]) => radarPicture("aircraft:player", site, "Lossiemouth", tracks, 116);
test("a caller on radar gets positions from itself, in round figures", () => {
  assert.equal(picture(track("aircraft:player", 0, 10 * NM), track("aircraft:nimrod-patrol-1", 4 * NM, 10 * NM)),
    "You are on radar. Positions are from you.\nMariner One: 000° true, 4 NM, about 3000 ft");
});
test("a caller the radar cannot see gets positions from the station", () => {
  const nimrod = track("aircraft:nimrod-patrol-1", 0, 14 * NM);
  const expected = "You are not on radar. Positions are from Lossiemouth.\nMariner One: 090° true, 14 NM, about 3000 ft";
  assert.equal(picture(nimrod), expected);
  assert.equal(picture(nimrod, track("aircraft:player", 5 * NM, 0, { live: false })), expected);
});
test("old tracks say so, unidentified ones stay unknown, and an empty picture is explicit", () => {
  assert.match(picture(track("aircraft:nimrod-patrol-1", 0, NM * 3, { live: false })), /about 3000 ft \(last seen 16 s ago\)/);
  assert.match(picture(track("aircraft:raider", 0, NM * 3)), /^Unknown: 090/m);
  assert.match(picture(), /No other radar contacts/);
});
