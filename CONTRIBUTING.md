# Contributing

- Use pnpm and Node 22 or newer. `pnpm install`, then `pnpm check` runs lint, typecheck, tests, the guard
  and the build; it must pass before a PR.
- To run the checks against React 19 (CI does too), `pnpm add -D react@^19 react-dom@^19 @types/react@^19 @types/react-dom@^19`, then `pnpm check`, then `git checkout package.json pnpm-lock.yaml && pnpm install --frozen-lockfile` before committing.
- This repo is public. Keep fixtures and examples synthetic. Do not paste real project names, absolute
  paths or data from other projects. `pnpm guard` scans for home paths, tokens and a private-name
  denylist (see README, "Public-content guard").
- The library never depends on its consumers: no imports from, or references to, an app that uses it.
  Consumers convert their data to the view model.
- Files ported from uigraph keep their header comment and are listed in `NOTICE`. Update both if you port
  or change one.
- Colors go through tones, tags and `--vw-*` CSS variables, never literals in components.
- `pnpm test:browser` runs real-browser checks (Playwright, headless Chromium) that jsdom cannot cover: SVG and
  PNG export (viewport and whole-diagram scope, light and dark), Tab panning to an off-screen node, and the
  edge flow on hover and focus (motion, still setting, reduced motion). Run
  `pnpm exec playwright install chromium` once. Exports are compared to the pixel snapshots in
  `test/browser/__snapshots__/<platform>/` (`maxDiffPixelRatio` 0.0005); after an intended visual change,
  refresh them with `pnpm test:browser --update-snapshots` and review the images. Fonts and antialiasing
  differ per OS, so only the platform you generated them on has baselines (currently macOS). CI runs the
  suite on Linux with `--ignore-snapshots`: every check except the pixel comparison, including the
  edge-presence check on each export. Linux pixel baselines, when wanted, come from a CI job.
