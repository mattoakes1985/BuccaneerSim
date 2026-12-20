import { regionFor } from "./regions.ts";
import { runwayStart, selectBase } from "./airfieldGeometry.ts";

const search = typeof location === "undefined" ? "" : location.search;
export const region = regionFor(new URLSearchParams(search).get("region"));
export const AIR_START = Object.freeze({ ...region.airStart });
export const BASE = selectBase(region.airfields, search);
export const RUNWAY_START = BASE && Object.freeze(runwayStart(BASE.runways[0]));
