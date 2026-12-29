import { airContact } from "./airContact.ts";
import type { RadarTrack } from "./radarSensor.ts";
import { radioStation } from "./radioStations.ts";

/** The station's own tracks in words. Bearings are from the caller only while the station can see the caller. */
export function radarPicture(callerId: string, site: { north: number; east: number; altitude: number }, siteName: string, tracks: readonly RadarTrack[], time: number, strangerName: (id: string) => string | undefined = () => undefined): string {
  const own = tracks.find(t => t.id === callerId && t.live);
  const from = { ...(own ?? site), heading: 0 };
  const reports = tracks.filter(t => t.id !== callerId).map(t => ({ t, ...airContact(from, t) })).sort((a, b) => a.rangeNm - b.rangeNm);
  const lines = reports.map(({ t, bearing, rangeNm, altitudeFt }) => `${radioStation(t.id)?.callsign ?? strangerName(t.id) ?? "Unknown"}: ${String(Math.round(bearing) % 360).padStart(3, "0")}° true, `
    + `${rangeNm < 1 ? "less than 1" : Math.round(rangeNm)} NM, ${t.surface ? "on the surface" : `about ${Math.max(500, Math.round(altitudeFt / 500) * 500)} ft`}${t.live ? "" : ` (last seen ${Math.round(time - t.seenAt)} s ago)`}`);
  return [own ? "You are on radar. Positions are from you." : `You are not on radar. Positions are from ${siteName}.`, ...(lines.length ? lines : ["No other radar contacts."])].join("\n");
}
