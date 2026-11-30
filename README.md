# Buccaneer Sim

Browser-native flight-simulation prototype. This project uses Vite to compile TypeScript and bundle the renderer, so do **not** open `index.html` with a `file://` URL.

## Run locally

```bash
npm install
npm run dev
```

Then open the localhost URL printed by Vite (normally `http://127.0.0.1:5173/`).

## Checks

```bash
npm run test
npm run typecheck
npm run build
```

## Flight-test controls

* `W` / `S` — pitch
* `A` / `D` — roll
* `Q` / `E` — yaw
* `R` / `F` — throttle
* `Backspace` — reset the test state

The current build is a graphics and fixed-timestep control foundation, not yet a full flight model.
