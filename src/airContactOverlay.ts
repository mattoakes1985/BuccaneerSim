import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import type { Scene } from "@babylonjs/core/scene";
import type { FlightState } from "./simulation";
import type { AutonomousAircraft } from "./autonomousAircraft";
import { airContact } from "./airContact";
export function createAirContactOverlay(labels: string[], scene: Scene, camera: FreeCamera, canvas: HTMLCanvasElement, initiallyVisible: boolean) {
  const panel=document.createElement("div");
  panel.style.cssText="position:fixed;top:18%;right:12px;z-index:1000;background:rgba(12,23,27,.88);color:#d6f5e3;padding:10px;font:12px monospace;max-width:90vw";
  const toggle=document.createElement("button");
  toggle.textContent="AI contacts";
  toggle.style.cssText="position:fixed;right:12px;top:14%;z-index:1001;padding:6px;background:#17282c;color:white;border:1px solid #71918a";
  const title=document.createElement("div"); title.textContent="DEV • AIR CONTACTS"; panel.append(title);
  const rows=labels.map(label=>{const row=document.createElement("button");row.style.cssText="display:block;width:100%;text-align:left;background:transparent;color:inherit;border:0;padding:7px 0;font:inherit";row.textContent=label;panel.append(row);return row;});
  const marker=document.createElement("div");
  marker.style.cssText="position:fixed;z-index:999;pointer-events:none;color:#baffc8;font:12px monospace;text-shadow:0 1px 3px black;transform:translate(-50%,-50%)";
  document.body.append(toggle,panel,marker);
  let visible=initiallyVisible, selected=0;
  toggle.onclick=()=>{visible=!visible;panel.hidden=!visible;marker.hidden=true;};
  rows.forEach((row,i)=>row.onclick=()=>{selected=i;});
  panel.hidden=!visible; marker.hidden=true;
  return (own: FlightState, contacts: (AutonomousAircraft|undefined)[])=>{
    if(!visible)return;
    const origin={north:own.positionNed.x,east:own.positionNed.y,altitude:-own.positionNed.z,heading:own.headingRadians};
    contacts.forEach((target,i)=>{
      if(!target){rows[i].textContent=labels[i]+" — unavailable";return;}
      const c=airContact(origin,target);
      const direction=Math.abs(c.relative)<1?"ahead":Math.round(Math.abs(c.relative))+"° "+(c.relative>0?"R":"L");
      rows[i].textContent=(i===selected?"▶ ":"  ")+labels[i]+" | "+String(Math.round(c.bearing)%360).padStart(3,"0")+"° | "+c.rangeNm.toFixed(1)+" nm | "+Math.round(c.altitudeFt)+" ft | "+direction+" | "+(c.differenceFt>=0?"+":"")+Math.round(c.differenceFt)+" ft";
    });
    marker.hidden=true;
    const target=contacts[selected];if(!target)return;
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
