// Modified from uigraph-oss/uigraph (Apache-2.0), https://github.com/uigraph-oss/uigraph
// Upstream file: viewer/src/features/diagram-portal/helpers/edge-handles.ts at commit c95782f.
// Changes: the sequence-diagram endpoint branch was removed. See NOTICE.
import type { Edge, Node } from "@xyflow/react";
import { getAbsoluteRect, pickHandleSide, positionToHandleId } from "./node-geometry";

const HANDLE_FIXABLE_EDGE_TYPES = new Set<string | undefined>([
  undefined,
  "default",
  "straight",
  "step",
  "smoothstep",
  "simplebezier",
]);

export function fixEdgeHandles(nodes: Node[], edges: Edge[]): Edge[] {
  const nodesById = new Map(nodes.map((n) => [n.id, n]));

  return edges.map((edge) => {
    if (edge.data?.handlesLocked) return edge;
    if (!HANDLE_FIXABLE_EDGE_TYPES.has(edge.type)) return edge;

    const source = nodesById.get(edge.source);
    const target = nodesById.get(edge.target);
    if (!source || !target) return edge;

    const sourceRect = getAbsoluteRect(source, nodesById);
    const targetRect = getAbsoluteRect(target, nodesById);

    const sourceSide = pickHandleSide(sourceRect, targetRect);
    const targetSide = pickHandleSide(targetRect, sourceRect);

    return {
      ...edge,
      sourceHandle: positionToHandleId(sourceSide, "source"),
      targetHandle: positionToHandleId(targetSide, "target"),
    };
  });
}
