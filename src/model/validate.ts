import type { ViewModel } from "./types";

export interface ValidationIssue {
  path: string;
  message: string;
}

/** Small structural check (no schema library). Returns an empty list when the model is usable. */
export function validateViewModel(model: unknown): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const bad = (path: string, message: string) => issues.push({ path, message });
  if (typeof model !== "object" || model === null) return [{ path: "", message: "not an object" }];
  const m = model as Partial<ViewModel>;
  if (m.version !== 1) bad("version", "must be 1");
  if (typeof m.id !== "string") bad("id", "must be a string");
  if (!Array.isArray(m.nodes)) bad("nodes", "must be an array");
  if (!Array.isArray(m.edges)) bad("edges", "must be an array");
  if (issues.length) return issues;

  const ids = new Set<string>();
  m.nodes!.forEach((n, i) => {
    if (typeof n?.id !== "string" || !n.id) {
      bad(`nodes[${i}].id`, "must be a non-empty string");
      return;
    }
    if (ids.has(n.id)) bad(`nodes[${i}].id`, `duplicate id "${n.id}"`);
    ids.add(n.id);
    if (typeof n.kind !== "string") bad(`nodes[${i}].kind`, "must be a string");
    if (typeof n.title !== "string") bad(`nodes[${i}].title`, "must be a string");
  });
  m.nodes!.forEach((n, i) => {
    if (n?.parent !== undefined && !ids.has(n.parent))
      bad(`nodes[${i}].parent`, `unknown parent "${n.parent}"`);
    if (n?.parent === n?.id) bad(`nodes[${i}].parent`, "a node cannot be its own parent");
  });
  // A sub-group's children sit in the group's lane (`laneLayout` ignores their own `lane`).
  const nodeById = new Map(m.nodes!.flatMap((n) => (n?.id ? [[n.id, n] as const] : [])));
  m.nodes!.forEach((n, i) => {
    const group = n?.parent === undefined ? undefined : nodeById.get(n.parent);
    if (n?.lane && group?.lane && n.lane !== group.lane)
      bad(
        `nodes[${i}].lane`,
        `"${n.lane}" differs from the lane "${group.lane}" of its group "${group.id}"`,
      );
  });
  if (m.lanes !== undefined) {
    if (!Array.isArray(m.lanes)) bad("lanes", "must be an array");
    else {
      const laneIds = new Set<string>();
      m.lanes.forEach((l, i) => {
        if (typeof l?.id !== "string" || !l.id) {
          bad(`lanes[${i}].id`, "must be a non-empty string");
          return;
        }
        if (laneIds.has(l.id)) bad(`lanes[${i}].id`, `duplicate id "${l.id}"`);
        laneIds.add(l.id);
      });
    }
  }
  const edgeIds = new Set<string>();
  m.edges!.forEach((e, i) => {
    if (typeof e?.id !== "string") {
      bad(`edges[${i}].id`, "must be a string");
      return;
    }
    if (edgeIds.has(e.id)) bad(`edges[${i}].id`, `duplicate id "${e.id}"`);
    edgeIds.add(e.id);
    if (!ids.has(e.source)) bad(`edges[${i}].source`, `unknown node "${e.source}"`);
    if (!ids.has(e.target)) bad(`edges[${i}].target`, `unknown node "${e.target}"`);
  });
  return issues;
}
