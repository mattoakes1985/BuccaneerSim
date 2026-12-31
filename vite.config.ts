import { defineConfig, loadEnv } from "vite";
import { releaseWaitMs, resolveBuildAssetRelease } from "./scripts/asset-release.ts";

// The JSBSim package resolves a sibling Emscripten module at runtime. Keeping
// it out of Vite's dependency pre-bundle preserves that package-relative URL.
export default defineConfig(async ({ command, mode }) => {
  const cwd = process.cwd();
  const base = command === "build" ? loadEnv(mode, cwd).VITE_ASSET_BASE_URL?.trim() : "";
  const release = base ? await resolveBuildAssetRelease(base, cwd, { waitMs: releaseWaitMs(process.env) }) : "";
  if (base) {
    if (release) console.info(`Using published asset release ${release}`);
    else console.warn("Asset release unavailable or incomplete. Building with local assets.");
  }
  return {
    define: { __ASSET_RELEASE_URL__: JSON.stringify(release) },
    optimizeDeps: { exclude: ["@0x62/jsbsim-wasm", "@0x62/jsbsim-wasm/wasm"] },
  };
});
