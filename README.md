# Buccaneer Sim

Browser-native flight-simulation prototype. This project uses Vite to compile TypeScript and bundle the renderer, so do **not** open `index.html` with a `file://` URL.

## Run locally

```bash
npm install
npm run dev
```

Then open the localhost URL printed by Vite (normally `http://127.0.0.1:5173/`).

[Plan a flight](docs/strike.md) from the briefing screen. Moray and Glens offer the same starts, objectives, practice ships, loadouts, weather and sea states. Glens uses a fictional training coast north of the mapped Highlands for the two airfields and fleet. Choose **Airborne** and **Free flight** to start over the Highlands.

For direct links, open `?base=lossiemouth` (default), `?base=kinloss` or `?base=inverness`. The HUD shows bearing and distance to the selected main runway midpoint.

## Checks

```bash
npm run test
npm run typecheck
npm run build
```

## Flight-test controls

* `↓` / `↑` — pull up / push down
* `←` / `→` — bank left / right
* `,` / `.` or `A` / `D` — rudder left / right
* `+` / `-` — increase / decrease persistent throttle
* `[` / `]` — trim nose down / up
* `W` — wheel brake while held
* `G` — gear up / down (locked down on the ground)
* `F` / `V` — flap, aileron droop and tailplane flap one step down / up (UP, 15-10-10, 30-20-20, 45-10-10, 45-25-25)
* `B` — blown wing (BLC) on / off
* `X` — airbrake in / out

The air start is clean at 18,000 kg; the runway start is 20,865 kg (46,000 lb) with 15-10-10 set.
`npm run flight:card` compares the model with four S.2 Aircrew Notes speeds. The lift increments were
calibrated to those speeds, so this checks calibration rather than proving the model.
* `C` — cycle chase, pilot, profile, plan and front views, followed by the underside in Moray
* `I` — rotate the bomb bay in flight over Moray
* `P` — pause to adjust sound, restart or plan another flight
* `N` — choose a mission on the map, `T` — map
* `Q` — ask the navigator for help
* `Space` — launch from the catapult or release stores in flight
* `O` — toggle the arrestor hook

The current build uses a provisional six-degree-of-freedom flight model and a basic pilot-view instrument frame. It is not yet a validated Buccaneer model or a complete cockpit.

See [articulated aircraft controls and rebuild instructions](docs/airframe.md).

## World data

[Moray airfield sources, estimates and rebuild instructions](docs/airfields.md). Airfield data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.

`python3 -I scripts/build-terrain.py <terrain50 zip> <openmap zip>` rebuilds `public/terrain` (needs numpy, scipy, pillow, pyshp).
Contains OS data © Crown copyright and database right 2026, used under the Open Government Licence.

Contains modified Copernicus Sentinel data 2019, 2021, 2022 and 2025. The
[Copernicus Sentinel Data legal notice](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice)
covers the Sentinel-2 L2A imagery used in Moray and the Glens. The Moray source
granules and acquisition metadata are listed in `scripts/moray-sentinel-scenes.json`.

Run `python3 scripts/build-imagery.py --region moray --scratch /path/to/cache`
with NumPy, Pillow, SciPy and rasterio to build Moray imagery. Use a scratch
directory outside the repo for the 10 m warped source arrays. For Glens, pass
`--region glens /path/to/glens_rgb_dn_10m.npy` with the existing north-first 10 m
British National Grid RGB array.

Ground features (roads, rivers, railway, woodland outlines) come from OS OpenMap Local and are built after the terrain:
`python3 -I scripts/build-map.py <openmap shp zip> [more zips]`. Field parcels and ground colours are invented.

## Cockpit model

The pilot's cockpit in `public/cockpit` is converted from the FlightGear Buccaneer S.2B and is
GPL-2.0; see `public/cockpit/README.md`. Rebuild it with
`python3 -I scripts/build-cockpit.py <checkout> public/cockpit/buccaneer-cockpit.glb`.
