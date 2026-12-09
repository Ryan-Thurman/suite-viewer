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

describe("elk adapter lane layout (partitioning)", () => {
  const elk = createElkAdapter();
  const step = (id: string, lane?: string, extra = {}) => node(id, undefined, { lane, ...extra });
  const m: ViewModel = {
    version: 1,
    id: "p",
    lanes: [
      { id: "intake", title: "Intake" },
      { id: "empty", title: "Empty" },
      { id: "fulfil", title: "Fulfil" },
    ],
    nodes: [
      step("recv", "intake"),
      step("log", "intake"),
      step("pack", "fulfil"),
      step("ship", "fulfil"),
      step("loose"),
      step("late", "extra"),
      node("g", undefined, { kind: "group", lane: "intake" }),
      node("kid", "g"),
    ],
    edges: [
      { id: "1", source: "recv", target: "pack" },
      { id: "2", source: "recv", target: "log" },
      { id: "3", source: "pack", target: "ship" },
      { id: "4", source: "ship", target: "recv" }, // back edge across lanes
      { id: "5", source: "recv", target: "kid" }, // endpoint outside the layout
    ],
  };

  it("RIGHT: lanes are ordered columns, empty lanes stay, all lanes share one length", async () => {
    const r = await elk.layoutLanes(m);
    expect(r.laneDirection).toBe("RIGHT");
    expect(r.lanes!.map((b) => b.lane.id)).toEqual([
      "intake",
      "empty",
      "fulfil",
      "extra",
      "__none__",
    ]);
    expect(r.lanes!.map((b) => b.count)).toEqual([2, 0, 2, 1, 1]);
    expect(new Set(r.lanes!.map((b) => b.rect.height)).size).toBe(1);
    for (let i = 1; i < r.lanes!.length; i++) {
      const a = r.lanes![i - 1].rect;
      expect(r.lanes![i].rect.x).toBe(a.x + a.width + 24);
    }
    for (const n of m.nodes.filter((n) => r.positions.has(n.id))) {
      const lane = n.lane ?? "__none__";
      const box = r.lanes!.find((b) => b.lane.id === lane)!.rect;
      const p = r.positions.get(n.id)!;
      expect(p.x).toBeGreaterThanOrEqual(box.x);
      expect(p.x + p.width).toBeLessThanOrEqual(box.x + box.width);
      expect(p.y).toBeGreaterThanOrEqual(64); // below the header
      expect(p.y + p.height).toBeLessThanOrEqual(box.y + box.height);
    }
    expect(r.positions.has("g")).toBe(false);
    expect(r.positions.has("kid")).toBe(false);
  });

  it("uses edges to order steps inside a lane, and keeps lane order along the flow", async () => {
    const r = await elk.layoutLanes({
      ...m,
      edges: [{ id: "1", source: "log", target: "recv" }],
    });
    const p = (id: string) => r.positions.get(id)!;
    // log feeds recv, so (same partition, RIGHT flow) log comes first along the flow axis.
    expect(p("log").x).toBeLessThan(p("recv").x);
    expect(p("recv").x).toBeLessThan(p("pack").x);
  });

  it("keeps lane order even when edges point backwards", async () => {
    const r = await elk.layoutLanes({
      ...m,
      edges: [{ id: "1", source: "pack", target: "recv" }],
    });
    const p = (id: string) => r.positions.get(id)!;
    expect(p("recv").x + p("recv").width).toBeLessThan(p("pack").x);
  });

  it("DOWN: lanes are rows", async () => {
    const r = await elk.layoutLanes(m, { direction: "DOWN" });
    expect(r.laneDirection).toBe("DOWN");
    expect(new Set(r.lanes!.map((b) => b.rect.width)).size).toBe(1);
    expect(r.lanes![0].rect.y).toBeLessThan(r.lanes![2].rect.y);
    expect(r.positions.get("recv")!.y).toBeLessThan(r.positions.get("pack")!.y);
    expect(r.positions.get("recv")!.x).toBeGreaterThanOrEqual(160); // right of the header
  });

  it("handles an empty model", async () => {
    const r = await elk.layoutLanes({ version: 1, id: "e", nodes: [], edges: [] });
    expect(r).toMatchObject({ width: 0, lanes: [] });
  });
});
