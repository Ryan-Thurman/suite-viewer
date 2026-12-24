import type { Edge } from "@xyflow/react";
import type { VEdge } from "../model/types";
import { type EdgeFlow, FLOW_EDGE_TYPE } from "./FlowEdge";
import { resolveEdgeLabel, type ToFlowOptions } from "./toFlow";

export interface FocusEdgesOptions {
  edgeLabels?: ToFlowOptions["edgeLabels"];
  /** "off" reveals labels only; "animate" and "still" also switch the edges to the flow edge. */
  edgeFlow?: "animate" | "still" | "off";
}

/**
 * Marks the one-hop edges of `active` (the hovered or focused node): reveals their labels and,
 * unless `edgeFlow` is "off", renders them with the flow edge, `data.flow` "out" when the edge
 * leaves `active` and "in" when it arrives (a self-loop counts as "out"). Every other edge is
 * returned as is, so with no active node nothing animates. Journey route edges (`vw-journey`) only
 * reveal their label: a flow in the accent color would hide which edges are the route.
 */
export function focusEdges(
  edges: Edge[],
  active: string | null,
  { edgeLabels, edgeFlow = "animate" }: FocusEdgesOptions = {},
): Edge[] {
  if (!active) return edges;
  return edges.map((e) => {
    const edge = (e.data as { edge?: VEdge } | undefined)?.edge;
    if (!edge || (e.source !== active && e.target !== active)) return e;
    const flow: EdgeFlow = e.source === active ? "out" : "in";
    const onRoute = e.className?.split(" ").includes("vw-journey");
    return {
      ...e,
      label: resolveEdgeLabel(edge, edgeLabels, true),
      ...(edgeFlow !== "off" &&
        !onRoute && {
          type: FLOW_EDGE_TYPE,
          data: { ...e.data, flow },
          className: `${e.className ?? ""} vw-edge-flowing`.trim(),
        }),
    };
  });
}
