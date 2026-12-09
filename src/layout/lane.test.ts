import { describe, expect, it } from "vitest";
import type { Rect, ViewModel, VNode } from "../model/types";
import { laneLayout, NO_LANE_ID } from "./lane";

const node = (id: string, lane?: string, extra: Partial<VNode> = {}): VNode => ({
  id,
  kind: "step",
  title: id,
  lane,
  ...extra,
});

const model: ViewModel = {
  version: 1,
  id: "pipeline",
  lanes: [
    { id: "build", title: "Build" },
    { id: "test", title: "Test" },
    { id: "ship", title: "Ship" },
  ],
  nodes: [
    node("compile", "build"),
    node("lint", "build"),
    node("package", "build"),
    node("unit", "test"),
    node("publish", "ship"),
  ],
  edges: [],
};

const contains = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

describe("laneLayout", () => {
  it("RIGHT: lanes are columns, steps stack top to bottom in model order", () => {
    const r = laneLayout(model);
    expect(r.laneDirection).toBe("RIGHT");
    const p = (id: string) => r.positions.get(id)!;
    expect(p("compile").x).toBe(p("lint").x);
    expect(p("compile").y).toBeLessThan(p("lint").y);
    expect(p("lint").y).toBeLessThan(p("package").y);
    expect(p("compile").x).toBeLessThan(p("unit").x);
    expect(p("unit").x).toBeLessThan(p("publish").x);
    expect(p("unit").y).toBe(p("compile").y);
  });

  it("DOWN: lanes are rows, steps run left to right", () => {
    const r = laneLayout(model, { direction: "DOWN" });
    const p = (id: string) => r.positions.get(id)!;
    expect(r.laneDirection).toBe("DOWN");
    expect(p("compile").y).toBe(p("lint").y);
    expect(p("compile").x).toBeLessThan(p("lint").x);
    expect(p("compile").y).toBeLessThan(p("unit").y);
    expect(p("unit").y).toBeLessThan(p("publish").y);
  });

  it("takes the direction from model.layout and lets options override it", () => {
    const down = { ...model, layout: { direction: "DOWN" as const } };
    expect(laneLayout(down).laneDirection).toBe("DOWN");
    expect(laneLayout(down, { direction: "RIGHT" }).laneDirection).toBe("RIGHT");
  });

  for (const direction of ["RIGHT", "DOWN"] as const) {
    it(`${direction}: lane rects share one length and contain their nodes`, () => {
      const r = laneLayout(model, { direction });
      const boxes = r.lanes!;
      expect(boxes.map((b) => b.lane.id)).toEqual(["build", "test", "ship"]);
      expect(boxes.map((b) => b.count)).toEqual([3, 1, 1]);
      const len = (b: Rect) => (direction === "RIGHT" ? b.height : b.width);
      expect(new Set(boxes.map((b) => len(b.rect))).size).toBe(1);
      for (const n of model.nodes) {
        const box = boxes.find((b) => b.lane.id === n.lane)!;
        expect(contains(box.rect, r.positions.get(n.id)!)).toBe(true);
      }
      const all = boxes.map((b) => b.rect);
      expect(r.width).toBe(Math.max(...all.map((b) => b.x + b.width)));
      expect(r.height).toBe(Math.max(...all.map((b) => b.y + b.height)));
    });
  }

  it("keeps declared empty lanes", () => {
    const m = { ...model, lanes: [{ id: "plan", title: "Plan" }, ...model.lanes!] };
    const r = laneLayout(m);
    expect(r.lanes![0]).toMatchObject({ lane: { id: "plan" }, count: 0 });
    expect(r.lanes![0].rect.x).toBeLessThan(r.lanes![1].rect.x);
  });

  it("appends undeclared lanes in first-seen order, titled by id", () => {
    const m = { ...model, nodes: [...model.nodes, node("x1", "zeta"), node("x2", "alpha")] };
    const lanes = laneLayout(m).lanes!;
    expect(lanes.map((b) => b.lane.id)).toEqual(["build", "test", "ship", "zeta", "alpha"]);
    expect(lanes[3].lane.title).toBe("zeta");
  });

  it("puts nodes with no lane in a final implicit lane", () => {
    const m = { ...model, nodes: [...model.nodes, node("loose")] };
    const lanes = laneLayout(m).lanes!;
    expect(lanes.at(-1)).toMatchObject({ lane: { id: NO_LANE_ID }, count: 1 });
    expect(laneLayout(model).lanes!.some((b) => b.lane.id === NO_LANE_ID)).toBe(false);
  });

  it("orders steps with compare and reads lanes through laneOf", () => {
    const r = laneLayout(model, { compare: (a, b) => b.id.localeCompare(a.id) });
    const p = (id: string) => r.positions.get(id)!;
    expect(p("package").y).toBeLessThan(p("lint").y);
    expect(p("lint").y).toBeLessThan(p("compile").y);

    const byKind = laneLayout(
      { ...model, nodes: [node("a", undefined, { tags: ["ship"] })] },
      { laneOf: (n) => n.tags?.[0] },
    );
    expect(byKind.lanes!.find((b) => b.lane.id === "ship")!.count).toBe(1);
  });

  it("ignores nested nodes and handles an empty model", () => {
    const m = { ...model, nodes: [...model.nodes, node("kid", "build", { parent: "compile" })] };
    expect(laneLayout(m).positions.has("kid")).toBe(false);
    const empty = laneLayout({ version: 1, id: "e", nodes: [], edges: [] });
    expect(empty).toMatchObject({ width: 0, lanes: [] });
  });

  it("ignores explicitly undefined options and groups without a lane", () => {
    const r = laneLayout(
      { ...model, nodes: [...model.nodes, node("frame", undefined, { kind: "group" })] },
      { nodeWidth: undefined, stepGap: undefined, direction: undefined },
    );
    expect(r.positions.has("frame")).toBe(false);
    expect(r.lanes!.some((b) => b.lane.id === NO_LANE_ID)).toBe(false);
    expect(r.lanes![0].count).toBe(3);
    for (const rect of r.positions.values())
      expect(Number.isFinite(rect.x + rect.y + rect.width)).toBe(true);
  });
});

describe("laneLayout sub-groups", () => {
  const sub = (collapsed = false): ViewModel => ({
    ...model,
    nodes: [
      node("compile", "build"),
      node("checks", "build", { kind: "group", title: "Checks", collapsed }),
      node("lint", undefined, { parent: "checks" }),
      node("types", "build", { parent: "checks" }),
      node("package", "build"),
      node("unit", "test"),
      node("publish", "ship"),
    ],
  });

  for (const direction of ["RIGHT", "DOWN"] as const) {
    it(`${direction}: children sit inside the frame, in step order, within the lane`, () => {
      const r = laneLayout(sub(), { direction });
      const p = (id: string) => r.positions.get(id)!;
      const along = (id: string) => (direction === "RIGHT" ? p(id).y : p(id).x);
      expect(contains(p("checks"), p("lint"))).toBe(true);
      expect(contains(p("checks"), p("types"))).toBe(true);
      expect(along("compile")).toBeLessThan(along("checks"));
      expect(along("lint")).toBeLessThan(along("types"));
      expect(
        along("checks") + (direction === "RIGHT" ? p("checks").height : p("checks").width),
      ).toBeLessThanOrEqual(along("package"));
      const box = r.lanes![0];
      for (const id of ["compile", "checks", "lint", "types", "package"])
        expect(contains(box.rect, p(id))).toBe(true);
      expect(box.count).toBe(4); // cards only; the frame is not a step
      // Cards share one cross-axis offset, in or out of the frame.
      const cross = (id: string) => (direction === "RIGHT" ? p(id).x : p(id).y);
      expect(cross("lint")).toBe(cross("compile"));
      // Lane length accounts for the sub-group's height.
      const len = (b: Rect) => (direction === "RIGHT" ? b.height : b.width);
      const plain = laneLayout(model, { direction }).lanes![0].rect;
      expect(len(box.rect)).toBeGreaterThan(len(plain) - 1);
      expect(new Set(r.lanes!.map((b) => len(b.rect))).size).toBe(1);
    });
  }

  it("a collapsed sub-group shrinks to its title strip and hides its children", () => {
    const open = laneLayout(sub());
    const closed = laneLayout(sub(true));
    expect(closed.hidden).toEqual(new Set(["lint", "types"]));
    expect(closed.positions.has("lint")).toBe(false);
    expect(closed.positions.get("checks")!.height).toBeLessThan(
      open.positions.get("checks")!.height,
    );
    expect(closed.lanes![0].count).toBe(2);
    expect(closed.lanes![0].rect.height).toBeLessThan(open.lanes![0].rect.height);
  });

  it("orders children with compare and ignores deeper nesting", () => {
    const m = sub();
    m.nodes.push(node("deep", "build", { parent: "lint" }));
    const r = laneLayout(m, { compare: (a, b) => b.id.localeCompare(a.id) });
    expect(r.positions.get("types")!.y).toBeLessThan(r.positions.get("lint")!.y);
    expect(r.positions.has("deep")).toBe(false);
  });

  it("an empty sub-group is just a title strip", () => {
    const m = { ...model, nodes: [node("g", "build", { kind: "group" })] };
    const r = laneLayout(m);
    expect(r.positions.get("g")!.height).toBe(36);
  });

  it("does not change the plain layout when there are no sub-groups", () => {
    expect(laneLayout(model).lanes![0].rect.width).toBe(240 + 32);
  });
});
