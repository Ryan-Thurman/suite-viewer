// Pure helpers over React Flow nodes and edges. Ported from uigraph (Apache-2.0); see NOTICE.
// auto-layout needs the optional `dagre` peer and is exported from "suite-viewer/dagre".
export { applyCollapsedFrames } from "./collapse-frames";
export { fixEdgeHandles } from "./edge-handles";
export { computeFrameAutoLayout, type FrameLabelSide } from "./frame-auto-layout";
export { isCollapsedFrame, isDescendantOf, isFrameNode, toggleFrameCollapsed } from "./frame-nodes";
export { applyHubEdgeOffsets } from "./hub-edge-offsets";
export { applyLabelCollisionOffsets } from "./label-collision";
export {
  applyLevelOfDetail,
  collapsedFontSize,
  LOD_BOUNDARY_LABEL_CLASS,
  LOD_COLLAPSED_CLASS,
  LOD_HIDDEN_CLASS,
  resolveVisibleDepth,
} from "./lod";
export {
  getAbsoluteRect,
  pickHandleSide,
  positionToHandleId,
  resolveAbsolutePosition,
  resolveMeasuredSize,
} from "./node-geometry";
export {
  applyParallelEdgeOffsets,
  type EdgeEndpointGeometry,
  offsetEdgeEndpoints,
} from "./parallel-edges";
