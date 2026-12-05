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

* `↓` / `↑` — pull up / push down
* `←` / `→` — bank left / right
* `,` / `.` or `A` / `D` — rudder left / right
* `+` / `-` — increase / decrease persistent throttle
* `[` / `]` — trim nose down / up
* `W` — wheel brake while held
* `C` — toggle pilot and chase views
* `R` / `T` — reset to airborne / runway start

The current build uses a provisional six-degree-of-freedom flight model and a basic pilot-view instrument frame. It is not yet a validated Buccaneer model or a complete cockpit.
