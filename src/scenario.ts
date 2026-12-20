import { region } from "./regions.ts";
import { runwayStart, selectBase } from "./airfieldGeometry.ts";

export const AIR_START = Object.freeze({ ...region.airStart });
export const BASE = selectBase(region.airfields, typeof location === "undefined" ? "" : location.search);
export const RUNWAY_START = BASE && Object.freeze(runwayStart(BASE.runways[0]));
