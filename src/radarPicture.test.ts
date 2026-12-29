import { test } from "node:test";
import assert from "node:assert/strict";
import { radarPicture } from "./radarPicture.ts";
import { createMorayAirTraffic } from "./morayAirTraffic.ts";
test("picture uses current position and identifies contacts",()=>{
 const t=createMorayAirTraffic()[0];
 const state={...t.state,north:0,east:1852,altitude:304.8};
 assert.equal(radarPicture({north:0,east:0,altitude:0,heading:0},[{id:t.id,state}]),"Sabre One: 090° true, 1.0 NM, 1000 ft");
});
test("empty picture is explicit",()=>assert.equal(radarPicture({north:0,east:0,altitude:0,heading:0},[]),"No simulated airborne contacts."));
