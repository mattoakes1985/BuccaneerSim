# Research Dossier — P1.1 flight-box force model

* **Question:** What smallest deterministic force model makes pitch, roll, throttle, energy and recovery readable before a full aircraft simulation exists?
* **Decision or experiment enabled:** Replace the target-speed proxy with a tunable, fixed-step lift/drag/thrust/gravity model and test it through one airborne recovery route.
* **Skill used:** game-systems-research
* **Scope boundary:** A fictional naval strike aircraft handling box only. No claim of certified Buccaneer data, weather model, damage, weapons, or full six-degree-of-freedom rigid-body fidelity.
* **Date:** 2026-11-30

## Variables and assumptions

| Variable | P1.1 value/range | Role |
| --- | --- | --- |
| Tick | 1/120 s | Authoritative simulation cadence. |
| Mass | 11,500 kg | Tunable strike-aircraft inertia proxy. |
| Wing reference area | 46 m² | Converts dynamic pressure to lift/drag magnitude. |
| Thrust | 0–96 kN | Gives a visible power/energy trade-off. |
| Lift coefficient | 0.18 + 4.8 × AoA, clamped | Produces lift from angle of attack without a lookup-table asset. |
| Drag coefficient | 0.022 + 0.065 × CL² | Produces induced-drag cost for high lift/turning. |
| Ground | Flat runway contact at 0 m | Deliberate P1.1 simplification; terrain collision is deferred. |

## Findings

| Claim | Evidence/source | Source quality | Confidence | Design implication |
| --- | --- | --- | --- | --- |
| Lift is proportional to dynamic pressure, wing area and lift coefficient. | [NASA Glenn — Lift Equation](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/lift-equation/) | Primary educational reference | High | Compute lift from current airspeed and a tunable AoA coefficient rather than driving speed to a target. |
| Drag also scales with dynamic pressure, area and a coefficient, and lift-induced drag makes higher lift costly. | [NASA Glenn — Modern Drag Equation](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/modern-drag-equation/) | Primary educational reference | High | Use a quadratic drag polar so turns/climbs consume energy. |
| Aircraft motion is the vector sum of thrust, drag, lift and weight divided by mass. | [NASA Glenn — Forces in a Climb](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/forces-in-a-climb/) | Primary educational reference | High | Keep force integration in simulation state; the camera/HUD only observe its result. |
| Coefficients require empirical validation for a real aircraft. | NASA Glenn lift/drag guidance | Primary educational reference | High | Name all values as tuning proxies and validate perceived handling through a human flight-box test, not historic performance claims. |

## Model and checks

* `q = 0.5 × rho × V²`; `L = q × S × CL`; `D = q × S × CD`; `a = (T + L - D + W) / mass`.
* Edge cases: clamp control inputs; limit accumulator to 250 ms; prevent ground penetration; do not generate lift at near-zero airspeed.
* Player hypothesis: adding throttle raises speed and gives climb authority; steep banking raises G and costs speed; releasing power results in a readable descent; returning to the runway at low speed completes the test.

## Revisit when

* A short human test cannot explain speed loss, climb response or banked turning from the HUD/camera.
* Ground contact or low-speed behaviour needs more than the flat-runway simplification.

## Next bounded action

* **Task type:** I1
* **Outcome:** Implement and browser-test the force model, chase camera, correctly scaled range and one nav-gate/recovery objective.
* **Proof:** Fixed-cadence test, force-response test and a live browser capture.
* **Stop condition:** The route is readable and recoverable; defer combat, advanced terrain and final art.
