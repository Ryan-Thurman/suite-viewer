import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Serves the browser-test fixture page (see playwright.config.ts).
export default defineConfig({ root: import.meta.dirname, plugins: [react()] });
