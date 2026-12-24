import { BaseEdge, type EdgeProps, EdgeText, getBezierPath } from "@xyflow/react";
import { type CSSProperties, memo } from "react";

/** Direction of an edge relative to the focused node: it leaves the node or arrives at it. */
export type EdgeFlow = "out" | "in";

/** Edge type id `GraphCanvas` gives the one-hop edges of the hovered or focused node. */
export const FLOW_EDGE_TYPE = "vw-flow";

const cssLength = (width: CSSProperties["strokeWidth"] = 1) =>
  typeof width === "number" ? `${width}px` : width;

/**
 * The default bezier edge plus a second path on top that carries the flow. The overlay uses
 * `pathLength={1}`, so its dash pattern and offset are fractions of the edge's length: every edge
 * shows the same number of dashes and finishes one cycle in the same time, however long it is.
 * Colors, motion and the still variant live in styles.css (`.vw-edge-flow-*`). The label is drawn
 * last so the overlay never covers it.
 */
export const FlowEdge = memo(function FlowEdge({
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  label,
  labelStyle,
  labelShowBg,
  labelBgStyle,
  labelBgPadding,
  labelBgBorderRadius,
  style,
  markerEnd,
  markerStart,
  interactionWidth,
  data,
}: EdgeProps) {
  const [path, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });
  const flow = (data as { flow?: EdgeFlow } | undefined)?.flow;
  return (
    <>
      <BaseEdge
        path={path}
        style={style}
        markerEnd={markerEnd}
        markerStart={markerStart}
        interactionWidth={interactionWidth}
      />
      {flow && (
        <path
          d={path}
          fill="none"
          pathLength={1}
          className={`vw-edge-flow vw-edge-flow-${flow}`}
          // A variable, not stroke-width itself: the still variant widens the overlay in CSS.
          style={{ "--vw-edge-flow-width": cssLength(style?.strokeWidth) } as CSSProperties}
          aria-hidden="true"
        />
      )}
      {label ? (
        <EdgeText
          x={labelX}
          y={labelY}
          label={label}
          labelStyle={labelStyle}
          labelShowBg={labelShowBg}
          labelBgStyle={labelBgStyle}
          labelBgPadding={labelBgPadding}
          labelBgBorderRadius={labelBgBorderRadius}
        />
      ) : null}
    </>
  );
});
