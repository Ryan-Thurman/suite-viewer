# Changelog

## Unreleased

- `GraphCanvas` `highlightIds` dims everything else with the class `vw-dim` (`--vw-dim-opacity`), plus a
  `nodeClassName` hook; both are a mapping step with no relayout. New "+N more" pseudo-node (`kind: "more"`,
  `VNode.moreOf`, `MoreNode`, `applyMoreNodes`) that expands on click, with an `onExpandMore` callback.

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
