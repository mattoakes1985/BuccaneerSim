import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import type { Scene } from "@babylonjs/core/scene";
import type { FlightState } from "./simulation";
import type { AutonomousAircraft } from "./autonomousAircraft";
import { airContact } from "./airContact";
export function createAirContactOverlay(labels: string[], scene: Scene, camera: FreeCamera, canvas: HTMLCanvasElement, initiallyVisible: boolean) {
  const panel=document.createElement("div");
  panel.style.cssText="position:fixed;top:18%;right:8px;z-index:1000;background:rgba(12,23,27,.85);color:#d6f5e3;padding:6px;border-radius:6px;font:11px monospace;width:190px;max-width:44vw;box-sizing:border-box";
  const toggle=document.createElement("button");
  toggle.textContent="AI contacts";
  toggle.style.cssText="position:fixed;right:8px;top:14%;z-index:1001;padding:5px;background:#17282c;color:white;border:1px solid #71918a;font:11px monospace";
  const header=document.createElement("button");
  const readout=document.createElement("div");
  readout.style.cssText="white-space:pre-line;line-height:1.4;padding:3px 0";
  const list=document.createElement("div");
  list.style.cssText="max-height:25vh;overflow-y:auto";
  const markerToggle=document.createElement("button");
  const styleButton=(button: HTMLButtonElement)=>{button.type="button";button.style.cssText="display:block;width:100%;text-align:left;background:transparent;color:inherit;border:1px solid #48635b;border-radius:3px;padding:5px 3px;font:inherit;white-space:normal";};
  styleButton(header);styleButton(markerToggle);
  const rows=labels.map(label=>{const row=document.createElement("button");styleButton(row);row.textContent=label;list.append(row);return row;});
  panel.append(header,readout,list,markerToggle);
  const marker=document.createElement("div");
  marker.style.cssText="position:fixed;z-index:999;pointer-events:none;color:#baffc8;font:12px monospace;text-shadow:0 1px 3px black;transform:translate(-50%,-50%)";
  document.body.append(toggle,panel,marker);
  let visible=initiallyVisible, selected=0, expanded=false, showMarker=true;
  const refresh=()=>{panel.hidden=!visible;list.hidden=!expanded;header.setAttribute("aria-expanded",String(expanded));markerToggle.textContent="Marker: "+(showMarker?"ON":"OFF");markerToggle.setAttribute("aria-pressed",String(showMarker));toggle.setAttribute("aria-expanded",String(visible));};
  toggle.onclick=()=>{visible=!visible;expanded=false;refresh();};
  header.onclick=()=>{expanded=!expanded;refresh();};
  markerToggle.onclick=()=>{showMarker=!showMarker;marker.hidden=true;refresh();};
  rows.forEach((row,i)=>row.onclick=()=>{selected=i;expanded=false;refresh();});
  refresh();marker.hidden=true;
  let lastReadout=0;
  return (own: FlightState, contacts: (AutonomousAircraft|undefined)[], hidden: (index: number) => boolean = () => false)=>{
    const origin={north:own.positionNed.x,east:own.positionNed.y,altitude:-own.positionNed.z,heading:own.headingRadians};
    rows.forEach((row,i)=>{row.hidden=hidden(i);});
    const count="Contacts ("+rows.filter(row=>!row.hidden).length+") "+(expanded?"▴":"▾");
    if(header.textContent!==count)header.textContent=count;
    if(hidden(selected))selected=0;
    const target=contacts[selected];
    const now=performance.now();
    if(visible && now-lastReadout>=100){
      lastReadout=now;
      if(!target)readout.textContent=labels[selected]+" — unavailable";
      else {
        const c=airContact(origin,target);
        const direction=Math.abs(c.relative)<1?"ahead":Math.round(Math.abs(c.relative))+"° "+(c.relative>0?"R":"L");
        const dn=target.north-origin.north,de=target.east-origin.east;
        const range=Math.hypot(dn,de);
        const closure=range>1?((own.velocityNed.x-Math.cos(target.heading)*target.speed)*dn+(own.velocityNed.y-Math.sin(target.heading)*target.speed)*de)/range*3600/1852:0;
        readout.textContent=labels[selected]+"\n"+String(Math.round(c.bearing)%360).padStart(3,"0")+"° · "+c.rangeNm.toFixed(1)+" nm\n"+Math.round(c.altitudeFt)+" ft · "+direction+"\nΔ "+(c.differenceFt>=0?"+":"")+Math.round(c.differenceFt)+" ft\n"+Math.round(Math.abs(closure))+" kt "+(closure>=0?"closing":"opening");
      }
    }
    marker.hidden=true;
    if(!showMarker||!target)return;
    const p=new Vector3(target.east,target.altitude,target.north);
    if(Vector3.Dot(p.subtract(camera.position),camera.getForwardRay().direction)<=0)return;
    const engine=scene.getEngine(),w=engine.getRenderWidth(),h=engine.getRenderHeight();
    const screen=Vector3.Project(p,Matrix.Identity(),scene.getTransformMatrix(),camera.viewport.toGlobal(w,h));
    if(screen.z<0||screen.z>1||screen.x<0||screen.x>w||screen.y<0||screen.y>h)return;
    const rect=canvas.getBoundingClientRect();
    marker.style.left=(rect.left+screen.x/w*rect.width)+"px";marker.style.top=(rect.top+screen.y/h*rect.height)+"px";
    marker.textContent="◇ "+labels[selected];marker.hidden=false;
  };
}
