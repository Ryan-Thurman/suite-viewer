import { type Edge, type Node, Position } from "@xyflow/react";
import { describe, expect, it } from "vitest";
import { applyAutoLayout } from "./auto-layout";
import { applyCollapsedFrames } from "./collapse-frames";
import { fixEdgeHandles } from "./edge-handles";
import { computeFrameAutoLayout } from "./frame-auto-layout";
import { isCollapsedFrame, isDescendantOf, toggleFrameCollapsed } from "./frame-nodes";
import { applyHubEdgeOffsets } from "./hub-edge-offsets";
import { applyLabelCollisionOffsets } from "./label-collision";
import {
  applyLevelOfDetail,
  collapsedFontSize,
  LOD_COLLAPSED_CLASS,
  LOD_HIDDEN_CLASS,
  resolveVisibleDepth,
} from "./lod";
import { getAbsoluteRect, pickHandleSide, positionToHandleId } from "./node-geometry";
import { applyParallelEdgeOffsets, offsetEdgeEndpoints } from "./parallel-edges";

const n = (id: string, x: number, y: number, extra: Partial<Node> = {}): Node => ({
  id,
  position: { x, y },
  data: {},
  width: 100,
  height: 40,
  ...extra,
});
const e = (id: string, source: string, target: string, extra: Partial<Edge> = {}): Edge => ({
  id,
  source,
  target,
  ...extra,
});

describe("node-geometry", () => {
  it("accumulates parent offsets", () => {
    const nodes = [n("p", 10, 20), n("c", 5, 5, { parentId: "p" })];
    const byId = new Map(nodes.map((x) => [x.id, x]));
    expect(getAbsoluteRect(nodes[1], byId)).toEqual({ x: 15, y: 25, width: 100, height: 40 });
  });
  it("picks the facing side", () => {
    const a = { x: 0, y: 0, width: 10, height: 10 };
    expect(pickHandleSide(a, { ...a, x: 100 })).toBe(Position.Right);
    expect(pickHandleSide(a, { ...a, y: 100 })).toBe(Position.Bottom);
    expect(positionToHandleId(Position.Top, "source")).toBe("source-top");
  });
});

describe("frame-nodes", () => {
  const nodes = [
    n("f", 0, 0, { type: "group", data: { collapsed: false } }),
    n("c", 5, 5, { parentId: "f", selected: true }),
  ];
  it("detects descendants and toggles collapse, clearing child selection", () => {
    expect(isDescendantOf(nodes, "c", "f")).toBe(true);
    expect(isDescendantOf(nodes, "f", "c")).toBe(false);
    const next = toggleFrameCollapsed(nodes, "f");
    expect(isCollapsedFrame(next[0])).toBe(true);
    expect(next[1].selected).toBe(false);
    expect(isCollapsedFrame(toggleFrameCollapsed(next, "f")[0])).toBe(false);
  });
});

describe("collapse-frames", () => {
  it("hides children and their edges, shows edges of the collapsed frame", () => {
    const nodes = [
      n("f", 0, 0, { type: "group", data: { collapsed: true }, width: 400, height: 300 }),
      n("c", 5, 5, { parentId: "f" }),
      n("o", 500, 0),
    ];
    const edges = [e("in", "c", "o"), e("out", "f", "o", { hidden: true })];
    const r = applyCollapsedFrames(nodes, edges);
    expect(r.nodes.find((x) => x.id === "c")?.hidden).toBe(true);
    expect(r.edges.find((x) => x.id === "in")?.hidden).toBe(true);
    expect(r.edges.find((x) => x.id === "out")?.hidden).toBe(false);
  });
  it("is the identity without collapsed frames", () => {
    const nodes = [n("a", 0, 0)];
    expect(applyCollapsedFrames(nodes, []).nodes).toBe(nodes);
  });
});

describe("lod", () => {
  it("resolves visible depth with hysteresis", () => {
    expect(resolveVisibleDepth(0.1, 0)).toBe(0);
    expect(resolveVisibleDepth(0.4, 0)).toBe(1);
    expect(resolveVisibleDepth(0.31, 0)).toBe(0); // sticks below 0.3 + hysteresis
    expect(resolveVisibleDepth(0.31, 3)).toBe(1);
    expect(resolveVisibleDepth(5, 0)).toBe(Number.POSITIVE_INFINITY);
  });
  it("sizes the collapsed font from the node box", () => {
    expect(collapsedFontSize(n("a", 0, 0, { width: 1000, height: 1000 }))).toBe(80);
    expect(collapsedFontSize({ ...n("a", 0, 0), width: undefined, height: undefined })).toBe(16);
  });
  it("hides deeper frames' children and collapses frames at the cut", () => {
    const nodes = [
      n("top", 0, 0, { type: "group", width: 800, height: 600 }),
      n("mid", 10, 10, { type: "group", parentId: "top", width: 400, height: 300 }),
      n("leaf", 20, 20, { parentId: "mid" }),
    ];
    const edges = [e("x", "leaf", "top")];
    const r = applyLevelOfDetail(nodes, edges, 0);
    const cls = (id: string) => r.nodes.find((x) => x.id === id)?.className;
    expect(cls("top")).toBe(LOD_COLLAPSED_CLASS);
    expect(cls("mid")).toBe(LOD_HIDDEN_CLASS);
    expect(cls("leaf")).toBe(LOD_HIDDEN_CLASS);
    expect(r.edges[0].className).toBe(LOD_HIDDEN_CLASS);
    const all = applyLevelOfDetail(nodes, edges, Infinity);
    expect(all.nodes.every((x) => x.className === undefined)).toBe(true);
  });
});

describe("edge-handles", () => {
  it("assigns facing handles and respects handlesLocked", () => {
    const nodes = [n("a", 0, 0), n("b", 400, 0)];
    const [fixed, locked] = fixEdgeHandles(nodes, [
      e("1", "a", "b"),
      e("2", "a", "b", { data: { handlesLocked: true } }),
    ]);
    expect(fixed.sourceHandle).toBe("source-right");
    expect(fixed.targetHandle).toBe("target-left");
    expect(locked.sourceHandle).toBeUndefined();
  });
});

describe("label-collision", () => {
  it("spreads overlapping labels perpendicular to the edge direction", () => {
    const nodes = [n("a", 0, 0), n("b", 400, 0)];
    const edges = [e("1", "a", "b", { label: "x" }), e("2", "a", "b", { label: "y" })];
    const out = applyLabelCollisionOffsets(nodes, edges);
    const o1 = out[0].data?.labelOffset as { x: number; y: number };
    const o2 = out[1].data?.labelOffset as { x: number; y: number };
    expect(o1.y).toBeCloseTo(-o2.y);
    expect(Math.abs(o1.y - o2.y)).toBe(22);
  });
  it("leaves a lone label alone", () => {
    const nodes = [n("a", 0, 0), n("b", 400, 0)];
    const edges = [e("1", "a", "b", { label: "x" })];
    expect(applyLabelCollisionOffsets(nodes, edges)[0]).toBe(edges[0]);
  });
});

describe("parallel-edges", () => {
  it("bundles edges between the same pair in either direction", () => {
    const out = applyParallelEdgeOffsets([e("1", "a", "b"), e("2", "b", "a"), e("3", "a", "c")]);
    expect(out[0].data?.parallelOffset).toBe(-14);
    expect(out[1].data?.parallelOffset).toBe(14);
    expect(out[2].data?.parallelOffset).toBeUndefined();
  });
  it("slides endpoints along the border and clamps", () => {
    const g = { x: 0, y: 0, position: Position.Right, width: 100, height: 40 };
    const r = offsetEdgeEndpoints(100, g, { ...g, position: Position.Left });
    expect(r.sourceY).toBe(12); // clamped to height/2 - margin
    expect(offsetEdgeEndpoints(0, g, g).sourceY).toBe(0);
  });
});

describe("hub-edge-offsets", () => {
  it("fans out edges that share a side of a hub node, ordered by the other end", () => {
    const nodes = [n("hub", 0, 100), n("t", 400, 0), n("m", 400, 100), n("b", 400, 200)];
    const edges = [e("e1", "hub", "b"), e("e2", "hub", "t"), e("e3", "hub", "m")];
    const out = applyHubEdgeOffsets(nodes, edges);
    const src = (id: string) => {
      const data = out.find((x) => x.id === id)?.data as { hubOffset: { source: number } };
      return data.hubOffset.source;
    };
    expect(src("e2")).toBe(-24);
    expect(src("e3")).toBe(0);
    expect(src("e1")).toBe(24);
  });
});

describe("frame-auto-layout", () => {
  it("wraps the frame around its children and shifts them inside", () => {
    const nodes = [
      n("f", 0, 0, { type: "group", width: 10, height: 10 }),
      n("c", 100, 100, { parentId: "f" }),
    ];
    const out = computeFrameAutoLayout(nodes, "f", "top")!;
    expect(out.find((x) => x.id === "c")?.position).toEqual({ x: 16, y: 44 });
    expect(out.find((x) => x.id === "f")?.width).toBe(132);
    expect(computeFrameAutoLayout(out, "f", "top")).toBeNull(); // converged
    expect(computeFrameAutoLayout(nodes, "missing", "top")).toBeNull();
  });
});

describe("auto-layout (dagre)", () => {
  it("lays out children inside frames and packs components", () => {
    const nodes = [
      n("f", 0, 0, { type: "group", width: 500, height: 500 }),
      n("a", 10, 10, { parentId: "f" }),
      n("b", 10, 100, { parentId: "f" }),
      n("solo", 900, 900),
    ];
    const out = applyAutoLayout(nodes, [e("1", "a", "b")], "TB");
    const f = out.find((x) => x.id === "f")!;
    expect(typeof f.style?.width).toBe("number");
    const a = out.find((x) => x.id === "a")!;
    const b = out.find((x) => x.id === "b")!;
    expect(b.position.y).toBeGreaterThan(a.position.y);
    expect(out).toHaveLength(4);
  });
});
