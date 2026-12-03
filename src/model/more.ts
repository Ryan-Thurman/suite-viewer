import type { ViewModel } from "./types";

/**
 * Resolves "+N more" pseudo-nodes (nodes with `kind: "more"` and `moreOf`).
 * - Unexpanded more node: the nodes in `moreOf` and all their descendants are removed, and every
 *   edge touching them is re-routed to the more node. Re-routed edges are deduplicated by
 *   source and target (the first keeps its id); self-loops on the more node are dropped.
 * - Expanded more node (its id is in `expanded`): the more node is dropped, its members stay.
 * Ids in `moreOf` that are not in the model are ignored, and in the result an unexpanded more
 * node's `moreOf` holds only the known, deduplicated direct members (so "+N" is the real count;
 * descendants of hidden groups are not counted). A more node with no known members is dropped
 * together with its edges. Pure; the input is not mutated.
 */
export function applyMoreNodes(model: ViewModel, expanded: ReadonlySet<string>): ViewModel {
  const mores = model.nodes.filter((n) => n.kind === "more");
  if (mores.length === 0) return model;

  const children = new Map<string, string[]>();
  for (const n of model.nodes)
    if (n.parent) children.set(n.parent, [...(children.get(n.parent) ?? []), n.id]);

  const dropped = new Set<string>();
  const resolved = new Map<string, string[]>(); // more node id -> known direct members
  const owner = new Map<string, string>(); // hidden node id -> more node id
  const known = new Set(model.nodes.map((n) => n.id));
  for (const m of mores) {
    if (expanded.has(m.id)) {
      dropped.add(m.id);
      continue;
    }
    const members = [...new Set(m.moreOf ?? [])].filter((id) => known.has(id) && id !== m.id);
    if (members.length === 0) {
      dropped.add(m.id);
      continue;
    }
    resolved.set(m.id, members);
    const stack = [...members];
    while (stack.length) {
      const id = stack.pop() as string;
      if (owner.has(id)) continue;
      owner.set(id, m.id);
      stack.push(...(children.get(id) ?? []));
    }
  }

  const nodes = model.nodes
    .filter((n) => !dropped.has(n.id) && !owner.has(n.id))
    .map((n) => (resolved.has(n.id) ? { ...n, moreOf: resolved.get(n.id) } : n));
  const present = new Set(nodes.map((n) => n.id));
  const seen = new Set(
    model.edges.filter((e) => !owner.has(e.source) && !owner.has(e.target)).map(edgeKey),
  );
  const edges: ViewModel["edges"] = [];
  for (const e of model.edges) {
    const source = owner.get(e.source) ?? e.source;
    const target = owner.get(e.target) ?? e.target;
    if (source === e.source && target === e.target) {
      if (!dropped.has(source) && !dropped.has(target)) edges.push(e);
      continue;
    }
    if (source === target || !present.has(source) || !present.has(target)) continue;
    const key = `${source}\0${target}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push({ ...e, source, target, sourcePort: undefined, targetPort: undefined });
  }
  return { ...model, nodes, edges };
}

const edgeKey = (e: { source: string; target: string }) => `${e.source}\0${e.target}`;
