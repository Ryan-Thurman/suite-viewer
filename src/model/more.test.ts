import { describe, expect, it } from "vitest";
import { applyMoreNodes } from "./more";
import type { ViewModel } from "./types";

const model: ViewModel = {
  version: 1,
  id: "m",
  nodes: [
    { id: "root", kind: "x", title: "Root" },
    { id: "g", kind: "group", title: "G" },
    { id: "a", kind: "x", title: "A", parent: "g" },
    { id: "b", kind: "x", title: "B" },
    { id: "c", kind: "x", title: "C" },
    { id: "more", kind: "more", title: "", moreOf: ["g", "b", "nope"] },
  ],
  edges: [
    { id: "e1", source: "root", target: "a" },
    { id: "e2", source: "root", target: "b" },
    { id: "e3", source: "b", target: "g" },
    { id: "e4", source: "c", target: "b" },
    { id: "e5", source: "root", target: "c" },
    { id: "e6", source: "root", target: "more", label: "keep" },
  ],
};

describe("applyMoreNodes", () => {
  it("removes members and their descendants, ignoring unknown ids", () => {
    const r = applyMoreNodes(model, new Set());
    expect(r.nodes.map((n) => n.id)).toEqual(["root", "c", "more"]);
  });

  it("re-routes edges to the more node, deduplicates and drops self-loops", () => {
    const r = applyMoreNodes(model, new Set());
    expect(r.edges.map((e) => [e.id, e.source, e.target])).toEqual([
      ["e4", "c", "more"],
      ["e5", "root", "c"],
      ["e6", "root", "more"],
    ]);
  });

  it("restores everything when expanded and does not mutate the input", () => {
    const r = applyMoreNodes(model, new Set(["more"]));
    expect(r.nodes.map((n) => n.id)).toEqual(["root", "g", "a", "b", "c"]);
    expect(r.edges.map((e) => e.id)).toEqual(["e1", "e2", "e3", "e4", "e5"]);
    expect(model.nodes).toHaveLength(6);
    expect(model.edges).toHaveLength(6);
  });

  it("returns the model untouched when there are no more nodes", () => {
    const plain = { ...model, nodes: model.nodes.slice(0, 5) };
    expect(applyMoreNodes(plain, new Set())).toBe(plain);
  });

  it("records the real member count and drops more nodes with no known members", () => {
    const r = applyMoreNodes(model, new Set());
    expect(r.nodes.find((n) => n.id === "more")?.moreOf).toEqual(["g", "b"]);
    const empty: ViewModel = {
      ...model,
      nodes: [
        ...model.nodes.filter((n) => n.id !== "more"),
        { id: "m0", kind: "more", title: "", moreOf: ["nope"] },
        { id: "m1", kind: "more", title: "" },
      ],
      edges: [{ id: "x", source: "root", target: "m0" }],
    };
    const e = applyMoreNodes(empty, new Set());
    expect(e.nodes.map((n) => n.id)).toEqual(["root", "g", "a", "b", "c"]);
    expect(e.edges).toEqual([]);
  });
});
