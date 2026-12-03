import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// `pnpm dev`: demo page with a synthetic model, served from ./demo.
export default defineConfig({ root: "demo", plugins: [react()] });
