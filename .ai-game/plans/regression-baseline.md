# F14/F15 — Baseline
2026-12-28. CI run 52412358004, commit 43541f7604b9c77324f71635c0dfab732bf13e64: npm ci, typecheck, npm test and build passed on Ubuntu / Node 22. https://github.com/mattoakes1985/BuccaneerSim/actions/runs/52412358004
No hardware measurements yet.

## Hardware protocol
Use Chrome on Mac mini M2 Pro, fixed viewport, browser version, device pixel ratio, backend and power settings; record exact commit. Run each scenario three times with tab visible, no input, record cold/warm cache separately. Use existing benchmark URL parameters:
- ?region=moray&bench=250&view=pilot
- ?region=moray&bench=250&view=chase
- ?region=moray&bench=1000&view=pilot
- ?region=glens&bench=250&view=pilot
- ?region=moray&bench=250&view=pilot&seconds=120 (check flight remains valid)
Wait for window.__bench.done. In Chrome DevTools console run:
```js
(()=>{const b=window.__bench;if(!b?.done||!b.frames.length)throw Error("Benchmark incomplete");const f=[...b.frames].sort((a,b)=>a-b);const q=p=>f[Math.floor(p*(f.length-1))];return JSON.stringify({url:location.href,userAgent:navigator.userAgent,viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,frames:f.length,simSeconds:b.simSeconds,p50:q(.5),p95:q(.95),p99:q(.99),max:f.at(-1),meanFps:1000/(f.reduce((a,v)=>a+v,0)/f.length),heapMb:b.heapMb,resources:b.resources})})()
```
Record displayed renderer backend separately. Heap availability varies by browser. Resource order: textures, loaded texture cache, geometries, meshes, materials. Existing loadMs is a timestamp, not a measured loading duration; do not treat it as elapsed load time.
Keep scripts/bench.py software-render results separate from GPU results. Do not compare different hardware/backend/resolution as regressions. Capture shoreline/cloud defects manually until reproducible automated scenarios exist. No performance threshold until repeatability measured. Regression baseline is verified; performance baseline remains open.
