import { airContact } from "./airContact.ts";
import type { AutonomousAircraft } from "./autonomousAircraft.ts";
import { radioStation } from "./radioStations.ts";
export interface RadarTrack { id: string; state: AutonomousAircraft }
export function radarPicture(own: Parameters<typeof airContact>[0], tracks: readonly RadarTrack[]): string {
  const airborne=tracks.filter(t=>t.state.phase!=="parked" && t.state.phase!=="taxi");
  const reports=airborne.map(t=>({name:radioStation(t.id)?.callsign ?? t.id,...airContact(own,t.state)})).sort((a,b)=>a.rangeNm-b.rangeNm);
  if(!reports.length) return "No simulated airborne contacts.";
  return reports.map(t=>`${t.name}: ${String(Math.round(t.bearing)%360).padStart(3,"0")}° true, ${t.rangeNm.toFixed(1)} NM, ${Math.round(t.altitudeFt/100)*100} ft`).join("\n");
}
