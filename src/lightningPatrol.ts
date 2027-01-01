import kinloss from "./airfields/kinloss.json" with { type: "json" };
import { offset, type Airfield, type Point } from "./airfieldGeometry.ts";
import { createSortie, createSortieAircraft, type SortiePlan } from "./aiSortie.ts";
import { createFighterCircuit } from "./fighterCircuit.ts";
import { buildTrack, nearestAlong, speedProfile } from "./sortiePath.ts";

export const LIGHTNING_LEADER = "aircraft:lightning-patrol-1";
export const LIGHTNING_WINGMAN = "aircraft:lightning-patrol-2";
export const isLightning = (id: string) => id === LIGHTNING_LEADER || id === LIGHTNING_WINGMAN;
const field = kinloss as unknown as Airfield;
const [runway] = field.runways;
export const KINLOSS_BASE = { east: runway.centre[0], north: runway.centre[1] };

const onRunway = (along: number): Point => offset(runway.centre, runway.heading, along - runway.length / 2, 0);
const VACATE = 2290;
const STANDS: readonly Point[] = [[-14340, -6621], [-14313, -6603]];
const corners = (points: readonly Point[], radius = 12) => points.map(at => ({ at, radius }));

function kinlossSortie(stand: number): SortiePlan {
  const position = STANDS[stand];
  // Use the south perimeter and the paved links at each end of runway 08.
  const westLink = field.taxiways[1].points;
  const out = buildTrack(corners([position, [-14370, -6599], ...westLink.slice(0, 5).reverse(),
    onRunway(7), onRunway(40)]), 1, 12);
  const eastLink = field.taxiways[4].points;
  const southLink = field.taxiways[32].points;
  const inbound = buildTrack(corners([onRunway(VACATE - 25), onRunway(VACATE),
    ...eastLink.slice(3, -1).reverse(), ...southLink.slice(0, -1).reverse(),
    ...westLink.slice(5).reverse(), stand === 0 ? [-14303, -6623] : [-14300, -6605], position]), 1, 12);
  return {
    elevation: field.elevation, runway, crossingRunways: [], turnaroundSeconds: 45,
    taxiOut: { track: out, holds: [], runwayHold: nearestAlong(out, onRunway(7), 0) - 65,
      limits: speedProfile(out, [{ from: 0, speed: 10 }], () => 0.8, 1.6) },
    taxiIn: { track: inbound, holds: [], limits: speedProfile(inbound, [
      { from: 0, speed: 5 }, { from: 70, speed: 14 }, { from: inbound.length - 70, speed: 5 }, { from: inbound.length - 3, speed: 1 },
    ], () => 0.8, 1.6) },
    air: { ...createFighterCircuit({ runway, heading: runway.heading, elevation: field.elevation, vacate: VACATE, breakDelayMetres: stand * 1100 }),
      rejoinRoom: 2500 },
  };
}

const plans = [kinlossSortie(0), kinlossSortie(1)];
export function createLightningPair() {
  const lead = createSortie(plans[0], 0, LIGHTNING_WINGMAN);
  lead.hold = true;
  return [
    createSortieAircraft("lightning-f6", lead),
    createSortieAircraft("lightning-f6", createSortie(plans[1], 0, LIGHTNING_LEADER, { right: -17, back: 20, down: 1.5 })),
  ] as const;
}
