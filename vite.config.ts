import { defineConfig } from "vite";

// The JSBSim package resolves a sibling Emscripten module at runtime. Keeping
// it out of Vite's dependency pre-bundle preserves that package-relative URL.
export default defineConfig({
  optimizeDeps: {
    exclude: ["@0x62/jsbsim-wasm", "@0x62/jsbsim-wasm/wasm"],
  },
});
