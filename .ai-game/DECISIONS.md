# Decisions

Record only choices that should not be rediscovered by a future agent.

```md
## ADR-### — Short title

* **Date:** YYYY-MM-DD
* **Status:** Proposed | Accepted | Superseded
* **Decision:** One sentence.
* **Why now:** Immediate problem solved.
* **Alternatives rejected:** Briefly explain.
* **Consequences:** What becomes easier, harder, or intentionally unavailable.
* **Revisit when:** A measurable trigger occurs.
```

## ADR-001 — Babylon.js with WebGPU preference and WebGL2 fallback

* **Date:** 2026-11-30
* **Status:** Accepted
* **Decision:** Use Babylon.js with a WebGPU-first engine selection path and rebuild into WebGL2 when WebGPU is unavailable.
* **Why now:** P0.1 needs a production-capable browser renderer that can demonstrate PBR, atmospheric post-processing and a durable route to later GPU effects without excluding compatible desktop browsers.
* **Alternatives rejected:** WebGPU-only rendering excludes useful fallback coverage; a raw WebGL/WebGPU renderer would spend the spike on engine plumbing; a heavy desktop-engine export is outside the browser-first contract.
* **Consequences:** Engine selection must occur before scene resources are created; visual features must be tested on both backends later. No claim of native-engine feature parity is made.
* **Revisit when:** A measured P2 scene misses the agreed frame-time target on either supported backend or an essential renderer feature fails parity.

## ADR-002 — Fixed 120 Hz simulation, variable-rate presentation

* **Date:** 2026-11-30
* **Status:** Accepted
* **Decision:** Advance authoritative flight-test state at a 120 Hz fixed step while input, rendering and HUD update at the browser's variable cadence.
* **Why now:** The first handling prototype needs repeatable tuning and must not make aircraft behaviour depend on monitor refresh rate or transient rendering stalls.
* **Alternatives rejected:** Rendering-time updates make repeatability impossible; a lower-fidelity presentation-only animation would conceal the eventual simulation boundary.
* **Consequences:** Simulation values are serializable and testable. Render transforms intentionally observe the latest state; interpolation is deferred until the flight box needs it.
* **Revisit when:** Measured P1.1 input latency or a later high-load scene shows the 120 Hz budget is unsuitable.

## ADR-003 — Coefficient-based flight box before detailed aircraft data

* **Date:** 2026-11-30
* **Status:** Accepted
* **Decision:** P1.1 uses tunable coefficient-based lift and drag plus thrust, gravity and flat-runway contact rather than target-speed animation or a claimed aircraft reproduction.
* **Why now:** The current rig cannot explain energy, climb, turn or recovery; these four forces form the smallest player-readable handling model.
* **Alternatives rejected:** More camera/UI polish over the target-speed rig leaves the central problem intact; a detailed exact-aircraft model needs data and validation beyond this flight-box task.
* **Consequences:** Flight parameters are visibly provisional and testable. Coefficients must be tuned against player observation; exact performance claims remain prohibited.
* **Revisit when:** P1.1 playtests expose a persistent handling ambiguity or we acquire a lawful, validated aircraft-data source for a higher-fidelity model.

## ADR-004 — EF2000-style primary keyboard flight contract

* **Date:** 2026-12-04
* **Status:** Superseded
* **Decision:** Use cursor arrows for pitch/roll, +/- for throttle and comma/period for rudder, with keyboard input returning towards a flyable trim after release.
* **Why now:** The first prototype mixed common game keys into primary flight control and stored accidental attitude, making its handling neither readable nor easy to recover.
* **Alternatives rejected:** Permanent key-driven attitude makes brief input destructive; a mouse-steered aircraft conflicts with EF2000's separate UI mouse model; a HOTAS-only scheme excludes the browser-first quick-start.
* **Consequences:** Keyboard play is assisted but the force model remains authoritative. Gamepad/HOTAS axes, deadzones, curves and user remapping are a future task.
* **Revisit when:** Superseded by ADR-006 after the flight-model review found that this assistance masked, rather than clarified, airframe behaviour.

## ADR-005 — JSBSim WebAssembly remains a bounded FDM laboratory dependency

* **Date:** 2026-12-05
* **Status:** Accepted
* **Decision:** Retain `@0x62/jsbsim-wasm@1.2.4-beta.4` as a development-only browser-FDM laboratory dependency, with an original integrity probe and no bundled third-party aircraft data.
* **Why now:** The existing target-attitude flight box cannot become credible by coefficient retuning. The browser probe proved that Vite can load JSBSim, populate its virtual filesystem, initialise an original model and advance it at 120 Hz.
* **Alternatives rejected:** Assuming a native-only FDM would be impossible in the browser; copying an upstream aircraft model with uncertain redistribution terms; replacing the live game immediately with an unvalidated XML model.
* **Consequences:** A future aircraft-model task may use JSBSim behind an explicit data/source ledger. The beta package, Vite exclusion and browser probe must remain tested; a successful smoke probe is not evidence that an aircraft flies credibly.
* **Revisit when:** An original naval-strike FDM passes the declared manoeuvre card, or the package's beta/API status becomes a measured maintenance blocker.

## ADR-006 — Raw airframe controls first; assistance is explicit and optional

* **Date:** 2026-12-05
* **Status:** Accepted
* **Decision:** Pitch, roll, yaw and power inputs must command control surfaces or rates through the FDM; releasing a digital key must neutralise the command, not force the aircraft back to a target attitude. Recovery/attitude assistance, if added, must be named and separately selectable.
* **Why now:** The prior return-to-trim behaviour made keyboard handling appear safe while bypassing the very dynamics the player needs to learn and judge.
* **Alternatives rejected:** Hidden auto-levelling as the default simulation path; a joystick-only control scheme; retaining the flight box merely because it is easy to recover.
* **Consequences:** The next FDM task needs a real input-to-surface path, persistent throttle, trim/configuration telemetry and separate accessibility settings. The EF2000-inspired keyboard layout may remain, but not its hidden attitude substitution.
* **Revisit when:** Recorded novice playtests show a specific assistance feature is needed and that feature can be added without changing the unassisted aircraft state.

## ADR-007 — Original six-degree-of-freedom prototype precedes any claimed aircraft data model

* **Date:** 2026-12-05
* **Status:** Accepted
* **Decision:** Use an original deterministic NED/body-axis rigid-body prototype as the live player FDM until an owned, sourced aircraft-data model can pass the same manoeuvre card.
* **Why now:** The target-attitude box was structurally incapable of representing surfaces, angular momentum, sideslip, engine lag, post-peak lift or landing gear contact. The browser JSBSim laboratory is viable, but does not provide lawful or validated Buccaneer data.
* **Alternatives rejected:** Retuning target pitch/bank controls; shipping an opaque beta XML FDM without source data; copying an upstream aircraft configuration; delaying all playable handling until a complete historic-data programme exists.
* **Consequences:** The player path now integrates forces and moments at 120 Hz through raw elevator/aileron/rudder/throttle inputs. Its coefficients are expressly provisional and must never be presented as historic Buccaneer performance. The renderer maps the same authoritative orientation/position used by the FDM.
* **Revisit when:** A source/assumption ledger and human manoeuvre card show that an original JSBSim or successor data model is demonstrably more credible without regressing determinism, browser delivery or input semantics.

## ADR-008 — One terrain heightfield serves both collision and presentation

* **Date:** 2026-12-05
* **Status:** Accepted
* **Decision:** Generate the visible terrain mesh from the same `terrainHeight` / `worldGroundHeight` function queried by the FDM, with a separate sea plane only below that land surface.
* **Why now:** The prior camera-facing coastal image made the runway view attractive at a distance while misrepresenting local ground and scale. The first collision-true runway test exposed that contradiction immediately.
* **Alternatives rejected:** Retaining a scenic backdrop; using an unrelated visual terrain mesh; importing an unbounded terrain/streaming stack before one readable route works.
* **Consequences:** Visual terrain is limited to the heightfield's present resolution and material budget, but altitude, runway contact and scenery agree. Art changes must preserve the shared terrain query or add a tested replacement.
* **Revisit when:** A measured readable-theatre task requires tiled terrain, heightmap streaming or detail objects and can demonstrate that each LOD preserves collision/mission truth.

## ADR-009 — Public dimensions constrain silhouette ratios, not simulation claims

* **Date:** 2026-12-05
* **Status:** Accepted
* **Decision:** Use the public S.2 length/span/height relationship only as a broad ratio envelope for the original gameplay model; retain an explicit statement that the mesh and FDM are not exact historical reproductions.
* **Why now:** The prior generic geometry had an approximately 1.7 length/span ratio and an oversized high tail, which read as a different aircraft category in the chase camera.
* **Alternatives rejected:** Copying an external mesh or three-view; continuing to adjust primitives only by aesthetic preference; treating visual ratio alignment as validation of the FDM.
* **Consequences:** The V3.1 parameterised model targets 1.40–1.48 length/span and a roughly 5 m visual wheel-to-fin height. This improves recognisability while keeping the art original and the handling assumptions independent.
* **Revisit when:** An owned/licensed art programme establishes a higher-fidelity reference and browser-budgeted LOD policy.

## ADR-010 — Keyboard axes have an explicit relative-authority envelope

* **Date:** 2026-12-05
* **Status:** Accepted
* **Decision:** Tune the prototype's raw surface/moment terms so that a short digital elevator hold is recoverable, aileron is the dominant bank control, and rudder produces yaw/sideslip rather than substituting for aileron.
* **Why now:** Measured one-second holds showed the previous elevator producing roughly 39° pitch while aileron produced only 6° bank, making keyboard flight feel backwards even though each control technically reached the FDM.
* **Alternatives rejected:** Hidden attitude leveling; accepting unbalanced binary-key sensitivity; presenting the pre-tune values as historic control authority.
* **Consequences:** The deterministic F1.2b card locks in a player-control envelope: a 0.5 s pitch pulse is visible but recoverable, a one-second aileron hold establishes useful bank, and a one-second rudder hold has substantially lower bank authority. A human test remains required.
* **Revisit when:** Recorded human play shows a specific usability problem, or a source-led airframe model supplies validated control derivatives.

## ADR-FR — Foundation reset

* **Date:** 2026-12-05
* **Status:** Accepted
* **Decision:** Replace the procedural aircraft, formula terrain, current flight coefficients and cockpit; allow licensed assets and data; keep the browser shell and fixed-step loop.
* **Why now:** Repeated bounded passes left every quality bar unmet. The live mass (11,500 kg) is below published empty weight (about 13,600 kg).
* **Alternatives rejected:** More refinement of the same methods. Moving to FlightGear stays a fallback.
* **Consequences:** Supersedes the original-art invariant and any earlier decision that conflicts. Old handling thresholds are characterisation only.
* **Revisit when:** A milestone fails its bar twice.

## ADR-FR1 — Licensed Buccaneer model and glTF loader

* **Date:** 2026-12-05
* **Status:** Accepted
* **Decision:** Ship manilov.ap's CC BY 4.0 model with on-screen credit, and add `@babylonjs/loaders` to load it.
* **Why now:** The code-built airframe could not meet the aircraft bar.
* **Consequences:** Credit must stay visible. The user's other reference images and SB-3 mod art are not redistributable and are not in the repository.
* **Revisit when:** The user rejects the model or it breaks the frame budget.

## ADR-FR2 — Keep the 120 Hz integrator; replace its aircraft data

* **Date:** 2026-12-05
* **Status:** Proposed until the user has flown it
* **Decision:** Do not move to JSBSim now. Keep the deterministic integrator and add S.2B weights, flap/droop/tailplane settings, BLC, gear, airbrake, a level-trim solver and sprung landing gear.
* **Why:** JSBSim supplies no Buccaneer data, so switching engines would add integration risk without adding accuracy.
* **Provenance:** Area, span, thrust: published S.2B summaries. Weights and four speeds: AP.4744B-AN (S.2). Lift increments: calibrated to those speeds using assumed attitudes (7.5 deg unstick pitch, 4.5 deg approach angle of attack) and an assumed 30-20-20 setting for D1. Inertia, drag, moments, gear geometry, stick gearing, aileron power: estimated.
* **Consequences:** The four cases are a calibration regression, not validation. No fuel burn, stores, bleed-thrust loss, flap limit speeds, asymmetric engine or aeroelastic effects.
* **Revisit when:** A source with aerodynamic data appears, or the user's flying shows the structure itself cannot produce the behaviour.

## ADR-FR3 — Real Moray world from Ordnance Survey open data

* **Date:** 2026-12-06
* **Status:** Proposed until the user has flown it
* **Decision:** 160 x 160 km around RAF Lossiemouth. Heights from OS Terrain 50; buildings and woodland from OS OpenMap Local (NH and NJ squares). Built offline by `scripts/build-terrain.py` into `public/terrain`. OGL credit on screen.
* **Not mapped:** building heights and colours, fields, moor, snow line, hangar shapes, vessels. These are estimated or illustrative. No woodland or buildings outside NH and NJ.
* **Rejected:** OS Open TOID (single points, no outlines).

## ADR-GD1: One-page gameplay direction and an ordered backlog

* **Date:** 2026-12-30
* **Status:** Accepted when Matt approves the wording and this merges
* **Decision:** [DIRECTION.md](DIRECTION.md) governs all gameplay work: exercises are the game and real incidents interrupt them, in one world. The roadmap's Now, Next and Later order replaces the earlier foundations-first sequence.
* **Rejected:** Adopting the full draft as the direction, because its aircraft, crew stations and multiplayer had no order. That detail is kept in [direction-reference.md](plans/direction-reference.md).
* **Consequences:** A flyable Phantom comes before any other new aircraft. Multiplayer needs its own decision. Live weapons are never used against friendly forces in an exercise.
* **Revisit when:** Matt changes the direction, or has flown the exercises and finds they do not carry the game.
