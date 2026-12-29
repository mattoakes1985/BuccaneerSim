export type RadioRole = "navigator" | "ground" | "tower" | "approach" | "radar" | "aircraft" | "maritime";
export interface RadioStation {
  readonly id: string;
  readonly role: RadioRole;
  readonly callsign: string;
  readonly voiceId: string;
}
/** Fictional working callsigns; historical allocations and frequencies are not asserted. */
export const morayRadioStations: readonly RadioStation[] = [
  {id:"navigator",role:"navigator",callsign:"Navigator",voiceId:"navigator-recorded"},
  {id:"lossiemouth-ground",role:"ground",callsign:"Lossie Ground",voiceId:"ground-lossie"},
  {id:"lossiemouth-tower",role:"tower",callsign:"Lossie Tower",voiceId:"tower-lossie"},
  {id:"kinloss-ground",role:"ground",callsign:"Kinloss Ground",voiceId:"ground-kinloss"},
  {id:"kinloss-tower",role:"tower",callsign:"Kinloss Tower",voiceId:"tower-kinloss"},
  {id:"moray-approach",role:"approach",callsign:"Moray Approach",voiceId:"approach-moray"},
  {id:"moray-radar",role:"radar",callsign:"Moray Radar",voiceId:"radar-moray"},
  {id:"aircraft:phantom-patrol-1",role:"aircraft",callsign:"Sabre One",voiceId:"pilot-sabre"},
  {id:"aircraft:phantom-patrol-2",role:"aircraft",callsign:"Sabre Two",voiceId:"pilot-sabre-two"},
  {id:"aircraft:nimrod-patrol-1",role:"aircraft",callsign:"Mariner One",voiceId:"pilot-mariner"},
  {id:"aircraft:shackleton-patrol-1",role:"aircraft",callsign:"Watchman One",voiceId:"pilot-watchman"},
  {id:"ark-royal",role:"maritime",callsign:"Ark Royal",voiceId:"maritime-ark"},
];
export function radioStation(id: string): RadioStation | undefined {
  return morayRadioStations.find(station=>station.id===id);
}
export interface RadioTransmission {
  readonly stationId: string;
  readonly recipientId: string;
  readonly text: string;
  readonly simulationTime: number;
}
export function transmissionCaption(message: RadioTransmission): string {
  return (radioStation(message.stationId)?.callsign ?? message.stationId)+": "+message.text;
}
