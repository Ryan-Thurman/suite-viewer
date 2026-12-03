import { resolve } from "node:path";
import { defineConfig } from "vite";

// Library build: ESM only. Peers and elkjs/dagre stay external so a consumer
// bundles exactly one copy of each. Types come from `tsc -p tsconfig.build.json`.
export default defineConfig({
  build: {
    lib: {
      entry: {
        index: resolve(import.meta.dirname, "src/index.ts"),
        dagre: resolve(import.meta.dirname, "src/dagre.ts"),
        "css-entry": resolve(import.meta.dirname, "src/css-entry.ts"),
        "elk-worker": resolve(import.meta.dirname, "src/elk-worker.ts"),
      },
      formats: ["es"],
      cssFileName: "styles",
    },
    rollupOptions: {
      external: [
        /^react($|\/)/,
        /^react-dom($|\/)/,
        /^@xyflow\/react($|\/)/,
        /^elkjs($|\/)/,
        /^dagre$/,
      ],
    },
  },
});
