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
  /** A journey to draw: route classes on its nodes and edges, and everything else dimmed. */
  journey?: JourneyOverlay;
}

/**
 * A journey resolved against the drawn nodes. `nodes[i]` is the drawn node id standing for step i
 * (the node itself, or the "+N more" node or collapsed frame hiding it); `edges[i]` is the edge id
 * leading into step i. `step` is the active index.
 */
export interface JourneyOverlay {
  /** Undefined where the step's node is not drawn at all. */
  nodes: readonly (string | undefined)[];
  edges: readonly (string | undefined)[];
  step: number;
}

const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" ") || undefined;

/**
 * Cheap mapping step over laid-out React Flow nodes and edges (no layout involved).
 * - Dim: with a non-empty `highlightIds`, a card is dimmed unless its id is listed (a "+N more"
 *   node counts as listed when any of its `moreOf` ids is). A frame is dimmed unless it or any of
 *   its descendants is highlighted. An edge is dimmed unless both endpoints are highlighted.
 * - `nodeClassName` classes are appended to the node's own class name.
 * - Journey: route nodes and edges get `vw-journey`, those up to the active step also
 *   `vw-journey-visited`, and the active node and the edge into it `vw-journey-active`. Without
 *   `highlightIds` the route nodes are the highlight set. Edges off the route are dimmed; an edge
 *   counts as on the route when its id is in `edges`, or when it joins two consecutive route nodes
 *   (either direction) where `edges` has no drawn edge.
 */
export function applyOverlay(
  flow: { nodes: Node[]; edges: Edge[] },
  { highlightIds, nodeClassName, modelNodes, journey }: OverlayOptions,
): { nodes: Node[]; edges: Edge[] } {
  const route = journey && journey.nodes.length > 0 ? journey : undefined;
  const given = highlightIds ? new Set(highlightIds) : undefined;
  const ids =
    given && given.size > 0
      ? given
      : route
        ? new Set(route.nodes.filter((id) => id !== undefined))
        : undefined;
  const dim = Boolean(ids && ids.size > 0);
  if (!dim && !nodeClassName) return flow;
  const nodeRoute = route ? journeyNodeClasses(route) : undefined;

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
      nodeRoute?.get(n.id),
      v ? nodeClassName?.(v) : undefined,
    );
    return className === n.className ? n : { ...n, className };
  });
  if (!dim) return { nodes, edges: flow.edges };

  const edgeRoute = route ? journeyEdgeClasses(route, flow.edges) : undefined;
  const edges = flow.edges.map((e) => {
    const onRoute = edgeRoute?.get(e.id);
    // Edge endpoints must be highlighted themselves, not merely lit as ancestor frames. With a
    // journey and no explicit highlight, only route edges stay lit.
    const lit =
      onRoute || ((!route || given?.size) && direct.has(e.source) && direct.has(e.target));
    const className = join(e.className, onRoute, lit ? undefined : "vw-dim");
    return className === e.className ? e : { ...e, className };
  });
  return { nodes, edges };
}

/** Class per drawn node on the route; a node visited twice takes its most advanced state. */
function journeyNodeClasses({ nodes, step }: JourneyOverlay): Map<string, string> {
  const out = new Map<string, string>();
  nodes.forEach((id, i) => {
    if (id !== undefined) mergeStepClass(out, id, i, step);
  });
  return out;
}

const STEP_CLASSES = [
  "vw-journey",
  "vw-journey vw-journey-visited",
  "vw-journey vw-journey-visited vw-journey-active",
];

/** Sets the class for step i on `id`, keeping the more advanced one when it is already set. */
function mergeStepClass(out: Map<string, string>, id: string, i: number, step: number) {
  const cls = STEP_CLASSES[i === step ? 2 : i < step ? 1 : 0];
  const prev = out.get(id);
  if (!prev || cls.length > prev.length) out.set(id, cls);
}

/** Class per drawn edge on the route, by edge id. */
function journeyEdgeClasses(
  { nodes, edges, step }: JourneyOverlay,
  drawn: readonly Edge[],
): Map<string, string> {
  const byId = new Map(drawn.map((e) => [e.id, e]));
  const byPair = new Map<string, string>();
  for (const e of drawn) {
    const key = `${e.source}\0${e.target}`;
    if (!byPair.has(key)) byPair.set(key, e.id);
  }
  const out = new Map<string, string>();
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1];
    const b = nodes[i];
    const named = edges[i];
    const id =
      named && byId.has(named)
        ? named
        : a === undefined || b === undefined || a === b
          ? undefined
          : (byPair.get(`${a}\0${b}`) ?? byPair.get(`${b}\0${a}`));
    if (id) mergeStepClass(out, id, i, step);
  }
  return out;
}
