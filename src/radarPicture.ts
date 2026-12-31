import { airContact } from "./airContact.ts";
import type { ContactCall } from "./navigation.ts";
import type { RadarTrack } from "./radarSensor.ts";
import { radioStation } from "./radioStations.ts";

type StrangerName = (id: string) => string | undefined;
export const contactName = (id: string, strangerName: StrangerName = () => undefined) => radioStation(id)?.callsign ?? strangerName(id) ?? "Unknown";

/** The station's own tracks, nearest first, in the round figures a controller would give. */
export function radarReports(callerId: string, site: { north: number; east: number; altitude: number }, tracks: readonly RadarTrack[], time: number, strangerName?: StrangerName): { own?: NonNullable<ContactCall["position"]>; contacts: ContactCall[] } {
  // Bearings are from the caller only while the station can see the caller.
  const own = tracks.find(t => t.id === callerId && t.live), from = { ...(own ?? site), heading: 0 };
  const self = own && airContact({ ...site, heading: 0 }, own);
  return { ...(self ? { own: { bearing: Math.round(self.bearing) % 360, rangeNm: Math.round(self.rangeNm * 2) / 2, from: { north: site.north, east: site.east } } } : {}), contacts: tracks.filter(t => t.id !== callerId).map(t => ({ t, ...airContact(from, t) })).sort((a, b) => a.rangeNm - b.rangeNm)
    .map(({ t, bearing, rangeNm, altitudeFt }) => ({
      id: t.id, name: contactName(t.id, strangerName), friendly: !!radioStation(t.id),
      position: { bearing: Math.round(bearing) % 360, rangeNm: rangeNm < 1 ? 0.5 : Math.round(rangeNm), ...(own ? {} : { from: { north: site.north, east: site.east } }) },
      ...(t.surface ? { surface: true } : { altitudeFt: Math.max(500, Math.round(altitudeFt / 500) * 500) }),
      ...(t.surface ? {} : { track: { northMps: t.northMps, eastMps: t.eastMps } }),
      ...(t.live ? {} : { age: Math.round(time - t.seenAt) }),
    })) };
}

/** The same reports in words. */
export function radarPicture(callerId: string, site: { north: number; east: number; altitude: number }, siteName: string, tracks: readonly RadarTrack[], time: number, strangerName?: StrangerName): string {
  const { own, contacts } = radarReports(callerId, site, tracks, time, strangerName);
  const lines = contacts.map(({ name, position, altitudeFt, age }) => `${name}: ${String(position!.bearing).padStart(3, "0")}° true, `
    + `${position!.rangeNm < 1 ? "less than 1" : position!.rangeNm} NM, ${altitudeFt === undefined ? "on the surface" : `about ${altitudeFt} ft`}${age === undefined ? "" : ` (last seen ${age} s ago)`}`);
  return [own ? "You are on radar. Positions are from you." : `You are not on radar. Positions are from ${siteName}.`, ...(lines.length ? lines : ["No other radar contacts."])].join("\n");
}
