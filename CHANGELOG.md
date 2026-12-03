# Changelog

## Unreleased

- `laneLayout` and `GraphCanvas layout="lane"`: nodes in labeled lanes (columns or rows), with optional
  `ViewModel.lanes` and `VNode.lane`, lane rectangles on `LayoutResult.lanes`, and `--vw-lane-bg*` tokens.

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
