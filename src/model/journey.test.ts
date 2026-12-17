import { describe, expect, it } from "vitest";
import { findRoute, resolveJourneyEdges } from "./journey";
import type { ViewModel } from "./types";

const node = (id: string) => ({ id, kind: "x", title: id.toUpperCase() });
const model: ViewModel = {
  version: 1,
  id: "routes",
  nodes: ["a", "b", "c", "d", "e", "lone"].map(node),
  edges: [
    { id: "ab", source: "a", target: "b" },
    { id: "bc", source: "b", target: "c" },
    { id: "ac", source: "a", target: "c", kind: "async" },
    { id: "cd", source: "c", target: "d" },
    { id: "ed", source: "e", target: "d" },
    { id: "dangling", source: "d", target: "nowhere" },
  ],
};

describe("findRoute", () => {
  it("returns the shortest forward route with the edge taken into each step", () => {
    expect(findRoute(model, "a", "d")).toEqual({
      id: "route:a:d",
      steps: [{ node: "a" }, { node: "c", edge: "ac" }, { node: "d", edge: "cd" }],
    });
  });

  it("breaks ties by model edge order", () => {
    const tie: ViewModel = {
      ...model,
      edges: [
        { id: "ab", source: "a", target: "b" },
        { id: "ae", source: "a", target: "e" },
        { id: "bd", source: "b", target: "d" },
        { id: "ed", source: "e", target: "d" },
      ],
    };
    expect(findRoute(tie, "a", "d")?.steps.map((s) => s.node)).toEqual(["a", "b", "d"]);
  });

  it("respects direction unless told to ignore it", () => {
    expect(findRoute(model, "d", "a")).toBeUndefined();
    expect(findRoute(model, "a", "e")).toBeUndefined();
    expect(findRoute(model, "a", "e", { direction: "any" })?.steps).toEqual([
      { node: "a" },
      { node: "c", edge: "ac" },
      { node: "d", edge: "cd" },
      { node: "e", edge: "ed" },
    ]);
  });

  it("skips filtered edges", () => {
    const r = findRoute(model, "a", "d", { edgeFilter: (e) => e.kind !== "async" });
    expect(r?.steps.map((s) => s.edge)).toEqual([undefined, "ab", "bc", "cd"]);
  });

  it("handles unknown nodes, unreachable nodes and from === to", () => {
    expect(findRoute(model, "a", "nowhere")).toBeUndefined();
    expect(findRoute(model, "zz", "a")).toBeUndefined();
    expect(findRoute(model, "a", "lone", { direction: "any" })).toBeUndefined();
    expect(findRoute(model, "b", "b")?.steps).toEqual([{ node: "b" }]);
  });
});

describe("resolveJourneyEdges", () => {
  it("prefers a known step edge, then forward, then reverse, else undefined", () => {
    const steps = [
      { node: "a" },
      { node: "c", edge: "ac" },
      { node: "b" }, // only b -> c exists: reverse
      { node: "a", edge: "gone" }, // unknown id: falls back to a -> b reversed
      { node: "lone" },
    ];
    expect(resolveJourneyEdges(model, { steps })).toEqual([undefined, "ac", "bc", "ab", undefined]);
  });
});
