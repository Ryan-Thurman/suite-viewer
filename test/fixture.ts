import type { ViewModel } from "../src/model/types";

// Synthetic data only. 20 nodes in a 4-level DAG with a cycle, a self-edge and a dangling edge,
// so the band layout exercises wrapping, balanced sub-rows and cycle breaking.
const mk = (id: string, files: number, parent?: string) => ({
  id,
  kind: "service",
  title: id.toUpperCase(),
  ...(parent ? { parent } : {}),
  metrics: [{ key: "files", label: "files", value: files }],
});

export const FIXTURE_FILES: Record<string, number> = {};
const nodes = [
  ["app", 40],
  ["cli", 12],
  ["api", 30],
  ["auth", 18],
  ["billing", 22],
  ["search", 25],
  ["jobs", 9],
  ["queue", 9],
  ["cache", 14],
  ["db", 33],
  ["log", 5],
  ["util-a", 3],
  ["util-b", 3],
  ["util-c", 8],
  ["util-d", 1],
  ["util-e", 1],
  ["util-f", 2],
  ["util-g", 4],
  ["util-h", 6],
  ["util-i", 7],
] as const;
for (const [id, f] of nodes) FIXTURE_FILES[id] = f;

export const FIXTURE_EDGES: [string, string][] = [
  ["app", "api"],
  ["cli", "api"],
  ["api", "auth"],
  ["api", "billing"],
  ["api", "search"],
  ["api", "jobs"],
  ["auth", "db"],
  ["billing", "db"],
  ["search", "cache"],
  ["jobs", "queue"],
  ["queue", "jobs"], // cycle
  ["db", "log"],
  ["cache", "log"],
  ["api", "api"], // self edge
  ["api", "ghost"], // dangling
  ["log", "util-a"],
  ["log", "util-b"],
  ["log", "util-c"],
  ["log", "util-d"],
  ["log", "util-e"],
  ["log", "util-f"],
  ["log", "util-g"],
  ["log", "util-h"],
  ["log", "util-i"],
  ["queue", "util-a"],
];

export const syntheticModel: ViewModel = {
  version: 1,
  id: "synthetic",
  title: "Synthetic services",
  nodes: nodes.map(([id, f]) => mk(id, f)),
  edges: FIXTURE_EDGES.map(([s, t], i) => ({ id: `e${i}`, source: s, target: t })),
};
