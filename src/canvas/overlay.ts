import type { Edge, Node } from "@xyflow/react";
import type { VNode } from "../model/types";
import type { CardData } from "./toFlow";

export interface OverlayOptions {
  /** Ids to keep at full strength; everything else gets the class `vw-dim`. Empty or unset: no dimming. */
  highlightIds?: ReadonlySet<string> | readonly string[];
  /** Extra class per node (for example path or selected state). Merged with existing classes. */
  nodeClassName?: (node: VNode) => string | undefined;
  /** The whole model, used to find descendants of frames. Defaults to the nodes in `nodes`. */
  modelNodes?: readonly VNode[];
}

const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" ") || undefined;

/**
 * Cheap mapping step over laid-out React Flow nodes and edges (no layout involved).
 * - Dim: with a non-empty `highlightIds`, a card is dimmed unless its id is listed (a "+N more"
 *   node counts as listed when any of its `moreOf` ids is). A frame is dimmed unless it or any of
 *   its descendants is highlighted. An edge is dimmed unless both endpoints are highlighted.
 * - `nodeClassName` classes are appended to the node's own class name.
 */
export function applyOverlay(
  flow: { nodes: Node[]; edges: Edge[] },
  { highlightIds, nodeClassName, modelNodes }: OverlayOptions,
): { nodes: Node[]; edges: Edge[] } {
  const ids = highlightIds ? new Set(highlightIds) : undefined;
  const dim = Boolean(ids && ids.size > 0);
  if (!dim && !nodeClassName) return flow;

  const vnodeOf = (n: Node) => (n.data as Partial<CardData>).node;
  const lit = new Set<string>();
  const direct = new Set<string>();
  if (ids && dim) {
    const all = modelNodes ?? flow.nodes.flatMap((n) => vnodeOf(n) ?? []);
    const parentOf = new Map(all.map((n) => [n.id, n.parent]));
    for (const n of all) {
      if (ids.has(n.id) || n.moreOf?.some((m) => ids.has(m))) {
        direct.add(n.id);
        // The node and every ancestor frame stay lit.
        for (let cur: string | undefined = n.id; cur && !lit.has(cur); cur = parentOf.get(cur))
          lit.add(cur);
      }
    }
  }

  const nodes = flow.nodes.map((n) => {
    const v = vnodeOf(n);
    const className = join(
      n.className,
      dim && !lit.has(n.id) ? "vw-dim" : undefined,
      v ? nodeClassName?.(v) : undefined,
    );
    return className === n.className ? n : { ...n, className };
  });
  if (!dim) return { nodes, edges: flow.edges };

  // Edge endpoints must be highlighted themselves, not merely lit as ancestor frames.
  const edges = flow.edges.map((e) =>
    direct.has(e.source) && direct.has(e.target)
      ? e
      : { ...e, className: join(e.className, "vw-dim") },
  );
  return { nodes, edges };
}
