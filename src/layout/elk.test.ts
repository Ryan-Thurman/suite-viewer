import { describe, expect, it } from "vitest";
import type { ViewModel } from "../model/types";
import { createElkAdapter } from "./elk";

const node = (id: string, parent?: string, extra = {}) => ({
  id,
  kind: "n",
  title: id,
  size: { width: 100, height: 40 },
  ...(parent ? { parent } : {}),
  ...extra,
});

describe("elk adapter (bundled engine)", () => {
  const elk = createElkAdapter();

  it("lays out a flat 4-node graph in layers", async () => {
    const res = await elk.flat(
      ["a", "b", "c", "d"].map((id) => ({ id, width: 100, height: 40 })),
      [
        { id: "1", source: "a", target: "b" },
        { id: "2", source: "a", target: "c" },
        { id: "3", source: "b", target: "d" },
      ],
    );
    const y = (id: string) => res.positions.get(id)!.y;
    expect(res.positions.size).toBe(4);
    expect(y("a")).toBeLessThan(y("b"));
    expect(y("b")).toBeLessThan(y("d"));
    expect(res.width).toBeGreaterThan(0);
    expect(res.height).toBeGreaterThan(0);
  });

  const grouped: ViewModel = {
    version: 1,
    id: "g",
    nodes: [
      node("g1", undefined, { kind: "group" }),
      node("a", "g1"),
      node("b", "g1"),
      node("g2", undefined, { kind: "group" }),
      node("c", "g2"),
      node("loose"),
    ],
    edges: [
      { id: "e1", source: "a", target: "b" },
      { id: "e2", source: "g1", target: "g2" }, // group-to-group edge (ELK compound mode would throw)
      { id: "e3", source: "b", target: "c" },
    ],
  };

  it("sizes expanded groups around their children without throwing", async () => {
    const res = await elk.layoutModel(grouped);
    const g1 = res.positions.get("g1")!;
    for (const id of ["a", "b"]) {
      const r = res.positions.get(id)!;
      expect(r.x).toBeGreaterThanOrEqual(g1.x);
      expect(r.y).toBeGreaterThanOrEqual(g1.y);
      expect(r.x + r.width).toBeLessThanOrEqual(g1.x + g1.width);
      expect(r.y + r.height).toBeLessThanOrEqual(g1.y + g1.height);
    }
    expect(res.hidden?.size).toBe(0);
  });

  it("hides children of collapsed groups", async () => {
    const m: ViewModel = {
      ...grouped,
      nodes: grouped.nodes.map((n) => (n.id === "g1" ? { ...n, collapsed: true } : n)),
    };
    const res = await elk.layoutModel(m);
    expect(res.hidden).toEqual(new Set(["a", "b"]));
    expect(res.positions.has("a")).toBe(false);
    expect(res.positions.has("g1")).toBe(true);
  });
});
