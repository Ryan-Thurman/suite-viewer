# Changelog

## Unreleased

- Route journey: `Journey` and `JourneyStep` types, `findRoute` (shortest route between two nodes) and
  `resolveJourneyEdges`. New `GraphCanvas` props `journey`, `journeyStep`, `onJourneyStep`, `journeyControls`
  and `journeyInterval`. They mark the route with `vw-journey*` classes, dim the rest, pan to the active step
  and show a step panel with previous, play and next. Route edges take no edge flow. `applyOverlay` takes a `journey` (`JourneyOverlay`). New
  theme tokens `--vw-journey`, `--vw-journey-active` and `--vw-journey-edge-width`. The demo has a route picker.
- Edge flow: the one-hop edges of the hovered or keyboard-focused card get a dash flowing from source to
  target, in one color for outgoing edges (`--vw-edge-flow-out`) and one for incoming (`--vw-edge-flow-in`).
  The overlay uses `pathLength=1`. New `GraphCanvas` prop `edgeFlow` (`"animate"` default, `"still"`,
  `"off"`); still is a translucent halo, and `prefers-reduced-motion: reduce` always draws it still.
  Keyboard focus (`:focus-visible`, not a mouse click) now also reveals edge
  labels in `edgeLabels="hover"` mode.

## 0.3.0

Lane sub-groups, ELK lane partitioning and an export fix. All additions are optional; 0.2.0 models
render unchanged.

- Fix: SVG and PNG exports had no edges in a real browser. Edges use `stroke: var(--vw-edge)`, which
  `html-to-image` copied unresolved. Export now pins the resolved `--vw-*` values on each captured element
  during capture and removes them afterwards.
- Lane sub-groups: a `kind: "group"` node with `lane` set stacks its direct children inside the lane under a
  title strip. A collapsed or empty sub-group shrinks to its title. New `LaneLayoutOptions` `groupHeader`
  and `groupPadding`. `validateViewModel` flags a child whose `lane` differs from its group's lane.
- Handle sides in lane layouts: edges between steps in the same lane connect along the lane. `CardData.handles`
  and `NodeHandles` render only the handles that are needed.
- `ElkAdapter.layoutLanes` and `GraphCanvas layout="lane-elk"`: layered ELK with one `elk.partitioning`
  partition per lane, for top-level nodes. Sub-groups are not supported there.
- Fix: `ElkAdapter.terminate()` no longer throws with the bundled single-thread engine.
- Tests and CI: real-browser checks (`pnpm test:browser`, Playwright and headless Chromium) for export in both
  scopes and themes and for Tab panning to an off-screen node. CI runs them on Linux without the pixel
  comparison, and runs `pnpm check` against React 19 as well as 18.
- Docs: README Lanes section and demo views "pipeline sub-groups" and "pipeline elk".

## 0.2.0

Lanes, edge styles, highlight and "+N more", keyboard navigation and export. All view-model
additions are optional; 0.1.0 models render unchanged.

- SVG and PNG export: `ref` handle on `GraphCanvas` (`toSvg`, `toPng`, `fitView`), viewport or whole-diagram scope, plus pure `toSvg`/`toPng`. Adds the `html-to-image` dependency.
- `GraphCanvas` `highlightIds` dims everything else with the class `vw-dim` (`--vw-dim-opacity`), plus a
  `nodeClassName` hook; both are a mapping step with no relayout. New "+N more" pseudo-node (`kind: "more"`,
  `VNode.moreOf`, `MoreNode`, `applyMoreNodes`) that expands on click, with an `onExpandMore` callback.
- `laneLayout` and `GraphCanvas layout="lane"`: nodes in labeled lanes (columns or rows), with optional
  `ViewModel.lanes` and `VNode.lane`, lane rectangles on `LayoutResult.lanes`, and `--vw-lane-bg*` tokens.
- Keyboard: nodes are Tab stops in reading order (`tabOrder` prop, `sortForTabOrder`), off-screen nodes are panned to and focused, Enter or Space opens, cards expose `role="button"`, a name and `aria-pressed`, and focus shows a `--vw-focus-ring` ring. Frame bodies are not focusable; their collapse toggles remain Tab stops.
- Edge styles and labels: theme-driven dash patterns (`--vw-edge-dash`, `--vw-edge-dot`), `VEdge.arrow`,
  `VEdge.labelVisibility`, `VEdge.dimmed` (`vw-dim`, `--vw-dim-opacity`), label variables
  (`--vw-edge-label-*`), and `resolveEdgeLabel`.
- Docs: README sections and demo views (services and pipeline) for each feature.

## 0.1.0

First version.

- View model types: `ViewModel`, `VNode`, `VEdge`, groups, tones, status, plus `validateViewModel`.
- ELK adapter (`createElkAdapter`): flat layered pass and grouped model layout (two-stage, no ELK compound
  mode), with an injectable worker factory and a `suite-viewer/elk-worker` entry.
- `bandLayout`: longest-path banded DAG layout with wrapped bands.
- Helpers ported from uigraph (Apache-2.0): level of detail, collapsed frames, label collision, parallel
  and hub edge offsets, frame auto layout, dagre auto layout (`suite-viewer/dagre`, optional peer).
- `GraphCanvas` React component on React Flow with a CSS-variable theme (`suite-viewer/styles.css`).
- Demo page (`pnpm dev`), public-content guard and CI.
