import type { VEdge, ViewModel } from "./types";

/** One stop of a journey: a node, optionally with the edge that leads into it from the previous stop. */
export interface JourneyStep {
  /** Id of the node at this step. */
  node: string;
  /**
   * Id of the edge taken from the previous step to this one. Optional: when left out,
   * `resolveJourneyEdges` picks an edge between the two nodes (either direction).
   */
  edge?: string;
  /** Short text shown for the step (defaults to the node title). */
  label?: string;
  /** Longer text for the step, for example a source location. */
  detail?: string;
}

/**
 * An ordered walk through a view model: a route between two nodes (`findRoute`) or a flow handed in
 * by the consumer (for example the hops of a call trace). Plain JSON like the view model.
 */
export interface Journey {
  id?: string;
  title?: string;
  steps: JourneyStep[];
}

export interface RouteOptions {
  /** "forward" (default) follows edges from source to target; "any" ignores edge direction. */
  direction?: "forward" | "any";
  /** Leave out edges for which this returns false. */
  edgeFilter?: (edge: VEdge) => boolean;
}

/**
 * Shortest route (fewest edges) from `from` to `to`, found by breadth-first search over
 * `model.edges`. Ties go to the edge that comes first in the model, so the result is stable.
 * Returns undefined when either node is unknown or no route exists. `from === to` is a
 * one-step journey. Each step after the first names the edge it takes.
 */
export function findRoute(
  model: ViewModel,
  from: string,
  to: string,
  { direction = "forward", edgeFilter }: RouteOptions = {},
): Journey | undefined {
  const known = new Set(model.nodes.map((n) => n.id));
  if (!known.has(from) || !known.has(to)) return undefined;

  const out = new Map<string, { next: string; edge: VEdge }[]>();
  const link = (a: string, b: string, edge: VEdge) => {
    const list = out.get(a);
    if (list) list.push({ next: b, edge });
    else out.set(a, [{ next: b, edge }]);
  };
  for (const e of model.edges) {
    if (!known.has(e.source) || !known.has(e.target) || (edgeFilter && !edgeFilter(e))) continue;
    link(e.source, e.target, e);
    if (direction === "any" && e.source !== e.target) link(e.target, e.source, e);
  }

  const via = new Map<string, { prev: string; edge: VEdge } | null>([[from, null]]);
  const queue = [from];
  for (let i = 0; i < queue.length && !via.has(to); i++) {
    const cur = queue[i];
    for (const { next, edge } of out.get(cur) ?? []) {
      if (via.has(next)) continue;
      via.set(next, { prev: cur, edge });
      queue.push(next);
    }
  }
  if (!via.has(to)) return undefined;

  const steps: JourneyStep[] = [];
  for (let cur: string | undefined = to; cur !== undefined; ) {
    const hop = via.get(cur);
    steps.push(hop ? { node: cur, edge: hop.edge.id } : { node: cur });
    cur = hop?.prev;
  }
  steps.reverse();
  return { id: `route:${from}:${to}`, steps };
}

/**
 * Edge id leading into each step (index 0 is always undefined). A step's own `edge` wins when it
 * names a known edge; otherwise the first edge from the previous node to this one, then the first
 * edge in the reverse direction. Undefined where no edge links the two nodes.
 */
export function resolveJourneyEdges(model: ViewModel, journey: Journey): (string | undefined)[] {
  const ids = new Set(model.edges.map((e) => e.id));
  const byPair = new Map<string, string>();
  for (const e of model.edges) {
    const key = `${e.source}\0${e.target}`;
    if (!byPair.has(key)) byPair.set(key, e.id);
  }
  return journey.steps.map((step, i) => {
    if (i === 0) return undefined;
    if (step.edge && ids.has(step.edge)) return step.edge;
    const prev = journey.steps[i - 1].node;
    return byPair.get(`${prev}\0${step.node}`) ?? byPair.get(`${step.node}\0${prev}`);
  });
}
