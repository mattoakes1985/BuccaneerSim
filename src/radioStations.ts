import { LIGHTNING_LEADER, LIGHTNING_WINGMAN } from "./lightningPatrol.ts";
import type { ContactCall } from "./navigation.ts";

export type RadioRole = "navigator" | "ground" | "tower" | "approach" | "radar" | "aircraft" | "maritime";
export interface RadioStation {
  readonly id: string;
  readonly role: RadioRole;
  readonly callsign: string;
  readonly voiceId: string;
  /** Aerial of a fixed station, metres. Aircraft transmit from wherever they are. */
  readonly site?: { readonly north: number; readonly east: number; readonly altitude: number };
  /** The ship it is aboard, where that is another name. Kept apart so that hearing of her does not name her on the plot. */
  readonly ship?: string;
  /** Beyond this range a listener is assumed to be on another frequency. Provisional. */
  readonly serviceNm?: number;
}
const LOSSIEMOUTH = { north: 0, east: 0, altitude: 35 }, KINLOSS = { north: -6626, east: -13_589, altitude: 30 },
  INVERNESS = { north: -17_714, east: -42_877, altitude: 30 };
/** Fictional working callsigns; historical allocations and frequencies are not asserted. */
export const morayRadioStations: readonly RadioStation[] = [
  {id:"navigator",role:"navigator",callsign:"Navigator",voiceId:"navigator-recorded"},
  {id:"lossiemouth-ground",role:"ground",callsign:"Lossie Ground",voiceId:"ground-lossie",site:LOSSIEMOUTH,serviceNm:5},
  {id:"lossiemouth-tower",role:"tower",callsign:"Lossie Tower",voiceId:"tower-lossie",site:LOSSIEMOUTH,serviceNm:15},
  {id:"kinloss-ground",role:"ground",callsign:"Kinloss Ground",voiceId:"ground-kinloss"},
  {id:"kinloss-tower",role:"tower",callsign:"Kinloss Tower",voiceId:"tower-kinloss",site:KINLOSS,serviceNm:15},
  {id:"inverness-tower",role:"tower",callsign:"Inverness Tower",voiceId:"tower-inverness",site:INVERNESS,serviceNm:15},
  {id:"moray-approach",role:"approach",callsign:"Moray Approach",voiceId:"approach-moray"},
  // Its radar is on the airfield being landed at, so the position comes with the landing.
  {id:"moray-talkdown",role:"approach",callsign:"Moray Talkdown",voiceId:"talkdown-moray",serviceNm:30},
  {id:"moray-radar",role:"radar",callsign:"Moray Radar",voiceId:"radar-moray",site:LOSSIEMOUTH,serviceNm:60},
  {id:"aircraft:phantom-patrol-1",role:"aircraft",callsign:"Sabre One",voiceId:"pilot-sabre"},
  {id:"aircraft:phantom-patrol-2",role:"aircraft",callsign:"Sabre Two",voiceId:"pilot-sabre-two"},
  {id:LIGHTNING_LEADER,role:"aircraft",callsign:"Lancer One",voiceId:"pilot-lancer"},
  {id:LIGHTNING_WINGMAN,role:"aircraft",callsign:"Lancer Two",voiceId:"pilot-lancer-two"},
  {id:"aircraft:nimrod-patrol-1",role:"aircraft",callsign:"Mariner One",voiceId:"pilot-mariner"},
  {id:"aircraft:shackleton-patrol-1",role:"aircraft",callsign:"Watchman One",voiceId:"pilot-watchman"},
  {id:"aircraft:ark-buccaneer-1",role:"aircraft",callsign:"Lance One",voiceId:"pilot-lance"},
  // Her position comes with each radio update, because she moves.
  {id:"ark-royal",role:"maritime",callsign:"Ark Royal",voiceId:"maritime-ark",serviceNm:15},
];
/** The player's own station. Kept out of the list above, which is the stations a player can call. */
export const playerRadioStation: RadioStation = {id:"aircraft:player",role:"aircraft",callsign:"Jackal One",voiceId:"pilot-jackal"};
/** The same station when the player flies the Phantom: another squadron, with a callsign and a voice of its own. */
export const fighterRadioStation: RadioStation = {...playerRadioStation,callsign:"Falcon One",voiceId:"pilot-falcon"};
let flying = playerRadioStation;
/** Who the player is on the radio. Chosen once for each page, because the aircraft is. */
export function flyAs(station: RadioStation): void { flying = station; }
export const playerCallsign = (): string => flying.callsign;
/** The Soviet cruiser, who only speaks to warn people off. Her position comes with each update. */
export const cruiserRadioStation: RadioStation = {id:"soviet-warship",ship:"ship:sverdlov-1",role:"maritime",callsign:"Soviet warship",voiceId:"maritime-soviet",serviceNm:15};
export function radioStation(id: string): RadioStation | undefined {
  return id===playerRadioStation.id ? flying : id===cruiserRadioStation.id ? cruiserRadioStation : morayRadioStations.find(station=>station.id===id);
}
export interface RadioTransmission {
  readonly stationId: string;
  readonly recipientId: string;
  readonly text: string;
  readonly simulationTime: number;
  /** Keys into the station voice's phrases, in spoken order. Captions still work without them. */
  readonly clips?: readonly string[];
  /** The contact this call describes, for whoever is keeping a plot. */
  readonly contact?: ContactCall;
  /** The listener has already said what they will do about this, so the pilot only acknowledges it. */
  readonly answered?: boolean;
}
export function transmissionCaption(message: RadioTransmission): string {
  return (radioStation(message.stationId)?.callsign ?? message.stationId)+": "+message.text;
}
