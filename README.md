# suite-viewer

A small TypeScript library for drawing architecture and dependency diagrams:

- a neutral **view model** (plain JSON) that your app converts its own data into,
- **layout adapters**: ELK (layered, with group frames) and a banded DAG grid,
- Apache-2.0 **helpers** ported from uigraph (level of detail, collapsed frames, edge offsets, auto layout),
- a React Flow **`<GraphCanvas>`** with a CSS-variable theme.

Status: 0.3.0, pre-release. The API can still change. The main branch also has the changes under
"Unreleased" in `CHANGELOG.md`. No new features are planned at the moment (as of 2026-12-30).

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
  layout="elk" // "elk" | "band" | "lane" | "preset"
  workerFactory={() => new ElkWorker()} // optional; without it ELK runs on the main thread
  colorOf={(tag) => (tag === "frontend" ? "var(--my-blue)" : undefined)}
  onSelect={(node) => console.log(node?.data)}
/>;
```

Give the canvas a parent with a height. Run `pnpm dev` for a demo page with synthetic data: a services view
and a pipeline view, with highlight, route journey, export and keyboard controls.

### View model

`ViewModel` is `{ version: 1, id, nodes, edges, groups?, lanes?, legend?, layout?, meta? }`, all serializable.

- `VNode`: `id`, `kind` (free text, picks the renderer), `title`, optional `subtitle`, `summary`, `parent`
  (nesting), `collapsed`, `tags`, `tone`, `status`, `metrics`, `ports`, `position`/`size` (pre-laid-out),
  `lane` (lane layout), `moreOf` ("+N more" nodes), `links`, and an opaque `data` handed back to callbacks.
- `VEdge`: `source`, `target`, optional `kind`, `label`, `weight`, `tone`, `style`, `direction`, `arrow`,
  `labelVisibility`, `dimmed`, `points`.
- `Tone`: `neutral | good | warn | bad | info | muted`. `VStatus`: `{ level, label?, score?, effect? }`.

There are no color fields. Emphasis comes from tones and tags; tones resolve to `--vw-tone-*` variables, and
`colorOf(tag)` can return a CSS color or `var(...)` per tag. `validateViewModel(model)` returns a list of
problems (duplicate ids, unknown parents, dangling edges).

#### Edges

```ts
const edge: VEdge = {
  id: "e2",
  source: "orders",
  target: "payments",
  label: "calls",
  style: "dashed", // "solid" (default) | "dashed" | "dotted"
  direction: "both", // "forward" (default) | "both" | "none"
  arrow: "open", // "closed" (default) | "open"
  labelVisibility: "always", // shows the label even when the canvas edgeLabels is "hover"
  tone: "info",
};
```

Edge visuals: `style` (`solid|dashed|dotted`), `tone`, `weight`, `direction`, `arrow` (`closed|open`),
`label`, `labelVisibility` (`always` shows it even when the canvas `edgeLabels` is `hover`) and `dimmed`
(class `vw-dim`, opacity `--vw-dim-opacity`). Dash patterns and label colors are theme variables
(`--vw-edge-dash`, `--vw-edge-dot`, `--vw-edge-label-*`).

#### Edge flow

While a card is hovered or has keyboard focus, `GraphCanvas` reveals the labels of its one-hop edges and
draws a dash flowing from source to target over each of them: `--vw-edge-flow-out` (default the accent) on
edges that leave the node, `--vw-edge-flow-in` (default the warn tone) on edges that arrive at it. The
overlay path uses `pathLength=1`, so the dash (`--vw-edge-flow-dash`, `--vw-edge-flow-period`) and the cycle
(`--vw-edge-flow-duration`) are the same on short and long edges. Keep `--vw-edge-flow-dash` and
`--vw-edge-flow-period` matched (the period is one dash plus one gap), or the motion jumps each cycle.
Keyboard focus means `:focus-visible`, so a mouse click alone does not keep the flow on. Frames and lanes
do not take the flow from a focused card. Nothing animates while no card has hover or keyboard focus.
Edges on the route of a [journey](#route-journey) take no flow, so the route stays readable.

```tsx
<GraphCanvas model={model} edgeFlow="still" />; // "animate" (default) | "still" | "off"
```

`"still"` shows the two colors as wide translucent halos without motion (dashed and dotted edges keep their
pattern), and `prefers-reduced-motion: reduce` always shows the still variant. `"off"` only reveals the labels.

#### Highlight and +N more

A node with `kind: "more"` and `moreOf: [ids]` is a "+N more" pseudo-node: while unexpanded, `GraphCanvas`
leaves the listed nodes out of the layout and re-routes their edges to it; clicking it (or Enter/Space)
expands them and calls `onExpandMore`. `title` overrides the "+N more" label; an empty title uses the
default. N counts the known ids in `moreOf`; a more node with none is dropped. Like collapsed groups, the
expanded set resets when the `model` object identity changes, so keep `model` stable.

```ts
{ id: "fulfil-more", kind: "more", title: "", moreOf: ["label", "handover", "track"], lane: "fulfil" }
```

`GraphCanvas` also takes `highlightIds` (everything else, and edges without both ends in the set, get the
class `vw-dim`; frames stay lit if a descendant is highlighted; a "+N more" node stays lit if any of its
`moreOf` ids is) and `nodeClassName(node)` for state classes. Neither re-runs the layout; a new set only
re-runs a cheap class mapping, so memoize it if it is large. An empty or unset value turns dimming off.

```tsx
const highlighted = selectedId ? new Set([selectedId, ...neighbourIds(selectedId)]) : undefined;
<GraphCanvas
  model={model}
  highlightIds={highlighted}
  onExpandMore={(node) => console.log(node.moreOf)}
/>;
```

`neighbourIds` is your own lookup over `model.edges`.

#### Route journey

A `Journey` is an ordered list of steps (`{ node, edge?, label?, detail? }`) to walk through. `findRoute(model,
from, to)` builds one: the shortest route by edge count (breadth-first, ties go to the earlier edge), following
edge direction unless `direction: "any"`, with an optional `edgeFilter`. It returns `undefined` when there is no
route. You can also build the steps from your own data, for example the hops of a call trace, and play them the
same way.

```tsx
const journey = useMemo(() => findRoute(model, "web", "mail"), [model]);
<GraphCanvas model={model} journey={journey} />;
```

While a journey is set, its nodes and edges get `vw-journey`. Steps up to the active one also get
`vw-journey-visited`, and the active node and the edge into it get `vw-journey-active`. The active node also has
`aria-current="step"`. Everything else is dimmed, unless `highlightIds` is set; then `highlightIds` decides the
dimming. The view pans to the active step (without animation under `prefers-reduced-motion: reduce`). A step whose node is hidden in a "+N more" node or a collapsed frame
is shown on that node. When a step has no `edge`, `resolveJourneyEdges` picks the first edge between the two
nodes, in either direction.

A panel at the top of the canvas has previous, play/pause and next buttons and shows the step label (its
`label`, else the node title) and its `detail`. Turn the panel off with `journeyControls={false}`, and set the
play speed with `journeyInterval` (ms per step, default 1500). At the first and last step, previous and next
get `aria-disabled` and do nothing, so they keep keyboard focus. The step is uncontrolled and resets to 0 when the
`journey` object changes, so memoize it. To control it, pass `journeyStep` and `onJourneyStep`. Colors come from
`--vw-journey`, `--vw-journey-active` and `--vw-journey-edge-width`. Changing the journey or the step does not
re-run the layout.

### Layout

```ts
import { bandLayout, byMetricDesc, createElkAdapter } from "suite-viewer";

const elk = createElkAdapter({ workerFactory });
const { positions, width, height, hidden } = await elk.layoutModel(model);
const bands = bandLayout(model, { compare: byMetricDesc("files") }); // synchronous
```

Lanes (pipeline stages): declare `lanes`, put each step in one with `lane`, and pass `layout="lane"`.

```tsx
const pipeline: ViewModel = {
  version: 1,
  id: "pipeline",
  lanes: [
    { id: "intake", title: "Intake" },
    { id: "fulfil", title: "Fulfil", hint: "Picking and dispatch" },
  ],
  nodes: [
    { id: "receive", kind: "step", title: "Receive", lane: "intake" },
    { id: "pack", kind: "step", title: "Pack", lane: "fulfil" },
  ],
  edges: [{ id: "e1", source: "receive", target: "pack" }],
};

<GraphCanvas model={pipeline} layout="lane" />;
```

- ELK runs flat passes (innermost group first, then the top level with groups as fixed atoms) because ELK's
  compound mode throws when a group is also an edge endpoint. Edges between nodes in different groups are
  rolled up to the groups. Children of collapsed groups are returned in `hidden`.
- `bandLayout` lays out top-level nodes in longest-path bands and wraps wide bands into balanced rows.
- `laneLayout(model, { direction })` places nodes in labeled lanes: declare `model.lanes` (`{ id, title, subtitle?, hint? }`)
  and set `node.lane`. RIGHT (default) makes lanes columns with steps stacked top to bottom; DOWN makes lanes rows.
  Empty declared lanes stay, undeclared lane ids are appended, and nodes without a lane go in a final
  "Unassigned" lane. `GraphCanvas layout="lane"` draws the lane backgrounds and headers. Edges play no part in
  placement; steps keep model order (or `compare`).
- Sub-groups: a `kind: "group"` node with `lane` is a labeled block inside that lane. It takes its place in the
  step order, and the nodes whose `parent` is the group are stacked inside it under a title strip. The frame has
  the usual collapse toggle; a collapsed sub-group shrinks to its title strip and its children go in `hidden`.
  Children sit in the group's lane (`validateViewModel` flags a child whose own `lane` differs). One level only:
  groups without a lane and deeper nesting are left out.
- Handle sides: with a lane layout, `GraphCanvas` gives every edge explicit handles (cards render handles with the
  ids `source-bottom`, `target-top`, ...). Edges between lanes follow the flow axis; an edge between two steps of
  the same lane (also across a sub-group) connects along the lane (bottom to top for RIGHT, right to left for DOWN,
  flipped when the target comes first) instead of looping sideways. This fixes edges between adjacent steps; an edge that skips a step (A to C with B
  between) still runs behind B. Edges to a sub-group frame itself are not drawn. Other layouts keep their default handles.
- ELK partitioning: `layout="lane-elk"` (or `elk.layoutLanes(model, options)`) puts each lane in an ELK partition, so
  the edges order the steps while lanes keep their order (declared, then undeclared in first-seen order, then
  "Unassigned"; `compare` does not apply, edges order the steps). The result has the same `lanes` and `laneDirection` as `laneLayout`, so the backgrounds look alike.
  Steps in a lane follow ELK layers, so a lane with chained steps grows across the flow axis; all lanes share one length.
  `LaneBox.count` counts cards, not sub-group frames.
  It lays out top-level nodes only: sub-groups and nested nodes are not supported there (use `layout="lane"`).

```tsx
<GraphCanvas model={pipeline} layout="lane-elk" workerFactory={workerFactory} />;
```

- React Flow note: controlled nodes never get measured sizes, so the canvas sets `initialWidth` and
  `initialHeight` on every node; without them the MiniMap renders blank.

### Helpers

Pure functions over React Flow nodes and edges, exported from the root entry: `applyLevelOfDetail`,
`resolveVisibleDepth`, `applyCollapsedFrames`, `applyLabelCollisionOffsets`, `applyParallelEdgeOffsets`,
`applyHubEdgeOffsets`, `fixEdgeHandles`, `computeFrameAutoLayout`. `applyAutoLayout` (dagre) is in
`suite-viewer/dagre`. Frames are React Flow nodes of type `group`. See `NOTICE` for attribution.

### Keyboard

Tab moves between cards in reading order (row by row for `DOWN`, column by column for `RIGHT`; override
with `tabOrder={(a, b) => number}`), Enter or Space calls `onOpen`, and the focus ring color is
`--vw-focus-ring`. A card with keyboard focus shows its edge flow and labels like a hovered one. Off-screen cards are panned into view as you Tab. Frame bodies are not Tab stops, but
their collapse toggles are (they come before the cards in DOM order).

```tsx
const byRank = (a: VNode, b: VNode) => Number(a.data?.rank ?? 0) - Number(b.data?.rank ?? 0);

<GraphCanvas model={model} tabOrder={byRank} onOpen={(node) => openDetails(node.id)} />;
```

Pass a stable `tabOrder` (module-level or `useCallback`): a new function each render re-sorts and re-creates
the nodes.

### Export

Pass a `ref` to `GraphCanvas` to export SVG or PNG data URLs. MiniMap, Controls, panels and the dotted
background are left out (`includeBackground: true` keeps the dots).

```tsx
const ref = useRef<GraphCanvasHandle>(null);
<GraphCanvas ref={ref} model={model} />;
const png = await ref.current?.toPng({ scope: "diagram", pixelRatio: 2 }); // or toSvg
ref.current?.fitView(); // fits the whole diagram into the view
```

`scope: "viewport"` (default) captures what is on screen. `scope: "diagram"` fits all nodes into an image
(`padding`, `maxWidth`, `maxHeight`). Because the canvas uses `onlyRenderVisibleElements`, the handle
renders every node for a couple of frames before capturing, then restores the mode. The background
defaults to the resolved `--vw-canvas`, so light and dark themes export correctly (`background:
"transparent"` is allowed). The pure `toSvg(root, options)` and `toPng(root, options)` are exported too
(diagram scope then needs `options.bounds`). The current selection and hover state are captured as shown, and diagram scope throws on an empty diagram. Limits: web fonts are fetched and embedded by
`html-to-image` and may fail on cross-origin CSS; cross-origin images without CORS headers are not
captured; very large diagrams are capped by browser canvas limits. The jsdom tests mock `html-to-image`;
`pnpm test:browser` exports in real Chromium (see CONTRIBUTING.md).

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

`pnpm check` runs lint, typecheck, the unit tests, the guard with its tests, and the build. It does not run
the browser tests: use `pnpm test:browser`. Scripts: `build`, `test`, `test:browser`, `lint`, `typecheck`, `guard`, `dev`.

## License

Apache-2.0. Includes modified Apache-2.0 code from uigraph; see `NOTICE`.
