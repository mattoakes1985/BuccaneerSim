# BL1 baseline (2026-12-07, software render, SwiftShader, 1280x720)
Harness: `?bench=<feet>&view=pilot|chase`; runner /tmp/shots/bench.py (Playwright; copy kept in scripts/bench.py).
Results (characterisation only, NOT GPU numbers): 250 ft pilot p50 1308 ms, p99 2159 ms; 1000 ft pilot p50 1350 ms; 250 ft chase p50 788 ms; ready in 3.8-5.1 s; JS heap 133-141 MB. 121 frames per 31 s sim.
Observed at 250 ft: tree cones identical, evenly spaced, uniformly sized; fields are flat tints with hard edges; no hedgerows; ground has no fine texture; runway and buildings read as Lossiemouth. At 1000 ft: field patchwork reads well, coast and runway recognisable, no visible seams.
