import { describe, expect, it } from "vitest";
import { createElkAdapter } from "../layout/elk";
import { applyMoreNodes } from "./more";
import type { ViewModel } from "./types";

describe("more node inside a group with ELK", () => {
  it("lays out a more node that has a parent", async () => {
    const model: ViewModel = {
      version: 1,
      id: "m",
      nodes: [
        { id: "g", kind: "group", title: "G" },
        { id: "a", kind: "x", title: "A", parent: "g" },
        { id: "b", kind: "x", title: "B", parent: "g" },
        { id: "c", kind: "x", title: "C", parent: "g" },
        { id: "more", kind: "more", title: "", parent: "g", moreOf: ["b", "c"] },
        { id: "out", kind: "x", title: "Out" },
      ],
      edges: [
        { id: "e1", source: "a", target: "b" },
        { id: "e2", source: "out", target: "c" },
        { id: "e3", source: "a", target: "more" },
      ],
    };
    const adapter = createElkAdapter();
    const r = await adapter.layoutModel(applyMoreNodes(model, new Set()));
    expect([...r.positions.keys()].sort()).toEqual(["a", "g", "more", "out"]);
  });
});
