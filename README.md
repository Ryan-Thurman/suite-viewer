# suite-viewer

A small TypeScript library for drawing architecture and dependency diagrams:

- a neutral **view model** (plain JSON) that your app converts its own data into,
- **layout adapters**: ELK (layered, with group frames) and a banded DAG grid,
- Apache-2.0 **helpers** ported from uigraph (level of detail, collapsed frames, edge offsets, auto layout),
- a React Flow **`<GraphCanvas>`** with a CSS-variable theme.

Status: 0.1.0, pre-release. The API can still change.

## Install

Not on npm yet. Install from the git URL; the package builds itself on install.

```sh
pnpm add github:Ryan-Thurman/suite-viewer @xyflow/react
```

Peers: `react` and `react-dom` `>=18 <20`, `@xyflow/react` `^12`. `dagre` is an optional peer, needed only for
`suite-viewer/dagre`. `elkjs` and `html-to-image` (export) are regular dependencies.

## Use

```tsx
import { GraphCanvas, type ViewModel } from "suite-viewer";
import "suite-viewer/styles.css";
import ElkWorker from "suite-viewer/elk-worker?worker"; // Vite; other bundlers: build your own Worker

const model: ViewModel = {
  version: 1,
  id: "example",
  nodes: [
    { id: "web", kind: "service", title: "Web", tags: ["frontend"] },
    { id: "api", kind: "service", title: "API", status: { level: "good", label: "healthy" } },
  ],
  edges: [{ id: "e1", source: "web", target: "api", label: "https" }],
};

<GraphCanvas
  model={model}
  layout="elk" // "elk" | "band" | "preset"
  workerFactory={() => new ElkWorker()} // optional; without it ELK runs on the main thread
  colorOf={(tag) => (tag === "frontend" ? "var(--my-blue)" : undefined)}
  onSelect={(node) => console.log(node?.data)}
/>;
```

Give the canvas a parent with a height. Run `pnpm dev` for a demo page with a synthetic model.

### View model

`ViewModel` is `{ version: 1, id, nodes, edges, groups?, legend?, layout?, meta? }`, all serializable.

- `VNode`: `id`, `kind` (free text, picks the renderer), `title`, optional `subtitle`, `summary`, `parent`
  (nesting), `collapsed`, `tags`, `tone`, `status`, `metrics`, `ports`, `position`/`size` (pre-laid-out),
  `links`, and an opaque `data` handed back to callbacks.
- `VEdge`: `source`, `target`, optional `kind`, `label`, `weight`, `tone`, `style`, `direction`, `points`.
- `Tone`: `neutral | good | warn | bad | info | muted`. `VStatus`: `{ level, label?, score?, effect? }`.

There are no color fields. Emphasis comes from tones and tags; tones resolve to `--vw-tone-*` variables, and
`colorOf(tag)` can return a CSS color or `var(...)` per tag. `validateViewModel(model)` returns a list of
problems (duplicate ids, unknown parents, dangling edges).

### Layout

```ts
import { bandLayout, byMetricDesc, createElkAdapter } from "suite-viewer";

const elk = createElkAdapter({ workerFactory });
const { positions, width, height, hidden } = await elk.layoutModel(model);
const bands = bandLayout(model, { compare: byMetricDesc("files") }); // synchronous
```

- ELK runs flat passes (innermost group first, then the top level with groups as fixed atoms) because ELK's
  compound mode throws when a group is also an edge endpoint. Edges between nodes in different groups are
  rolled up to the groups. Children of collapsed groups are returned in `hidden`.
- `bandLayout` lays out top-level nodes in longest-path bands and wraps wide bands into balanced rows.
- React Flow note: controlled nodes never get measured sizes, so the canvas sets `initialWidth` and
  `initialHeight` on every node; without them the MiniMap renders blank.

### Helpers

Pure functions over React Flow nodes and edges, exported from the root entry: `applyLevelOfDetail`,
`resolveVisibleDepth`, `applyCollapsedFrames`, `applyLabelCollisionOffsets`, `applyParallelEdgeOffsets`,
`applyHubEdgeOffsets`, `fixEdgeHandles`, `computeFrameAutoLayout`. `applyAutoLayout` (dagre) is in
`suite-viewer/dagre`. Frames are React Flow nodes of type `group`. See `NOTICE` for attribution.

### Export

Pass a `ref` to `GraphCanvas` to export SVG or PNG data URLs. MiniMap, Controls, panels and the dotted
background are left out (`includeBackground: true` keeps the dots).

```tsx
const ref = useRef<GraphCanvasHandle>(null);
<GraphCanvas ref={ref} model={model} />;
const png = await ref.current?.toPng({ scope: "diagram", pixelRatio: 2 }); // or toSvg
```

`scope: "viewport"` (default) captures what is on screen. `scope: "diagram"` fits all nodes into an image
(`padding`, `maxWidth`, `maxHeight`). Because the canvas uses `onlyRenderVisibleElements`, the handle
renders every node for a couple of frames before capturing, then restores the mode. The background
defaults to the resolved `--vw-canvas`, so light and dark themes export correctly (`background:
"transparent"` is allowed). The pure `toSvg(root, options)` and `toPng(root, options)` are exported too
(diagram scope then needs `options.bounds`). The current selection and hover state are captured as shown, and diagram scope throws on an empty diagram. Limits: web fonts are fetched and embedded by
`html-to-image` and may fail on cross-origin CSS; cross-origin images without CORS headers are not
captured; very large diagrams are capped by browser canvas limits. Not verified in a real browser here
(jsdom tests mock `html-to-image`).

### Theming

All colors resolve through `--vw-*` variables defined in `src/styles/theme.css` (canvas, panel, text, border,
accent, edge, tones, radius, fonts). Defaults follow `prefers-color-scheme`; set `data-theme="light|dark"` on
an ancestor to force one. Bind to your app's palette by overriding the variables:

```css
.vw-root {
  --vw-canvas: var(--background);
  --vw-text: var(--foreground);
  --vw-accent: var(--primary);
}
```

## The library never depends on consumers

`suite-viewer` must never import, reference or know about an app that uses it. The dependency points one
way: apps convert their data to the view model, the library draws it. Types, names and colors of any
consumer stay in that consumer's adapter code. New features take view-model fields, not app-specific hooks.

## Public-content guard

This repo is public. `pnpm guard` (`scripts/check-public-content.mjs`, also a CI step) fails on absolute
home-directory paths, private-key blocks, common credential tokens, credential-like files, and any entry of a
private-name denylist. The denylist is never committed:

- **CI**: set the repository secret `PUBLIC_CONTENT_DENYLIST` (Settings, Secrets and variables, Actions) to a
  newline-separated list of names and path fragments. Lines starting with `#` are comments.
- **Local**: put the same list in `.public-content-denylist` at the repo root (git-ignored).

Matching is case-insensitive and whole-word. Findings print file, line and rule number only, never the
entry or the line, so CI logs do not leak the list. Without a denylist the guard warns and runs only the
built-in checks; on pushes CI passes `--require-denylist` semantics via `PUBLIC_CONTENT_REQUIRE_DENYLIST=1`,
so a missing secret fails the run. Pull requests from forks have no secrets and only get the built-in checks.

## Development

`pnpm check` runs everything. Scripts: `build`, `test`, `lint`, `typecheck`, `guard`, `dev`.

## License

Apache-2.0. Includes modified Apache-2.0 code from uigraph; see `NOTICE`.
