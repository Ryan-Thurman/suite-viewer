# Changelog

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
