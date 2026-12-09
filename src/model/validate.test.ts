import { describe, expect, it } from "vitest";
import { syntheticModel } from "../../test/fixture";
import { validateViewModel } from "./validate";

describe("validateViewModel", () => {
  it("accepts a good model (ignoring the intentionally dangling fixture edge)", () => {
    const issues = validateViewModel(syntheticModel);
    expect(issues.map((i) => i.message)).toEqual(['unknown node "ghost"']);
  });
  it("reports structural problems", () => {
    expect(validateViewModel(null)).toHaveLength(1);
    expect(validateViewModel({ version: 2 }).length).toBeGreaterThan(0);
    const dup = {
      version: 1,
      id: "x",
      nodes: [
        { id: "a", kind: "k", title: "A" },
        { id: "a", kind: "k", title: "A", parent: "a" },
      ],
      edges: [],
    };
    const msgs = validateViewModel(dup).map((i) => i.message);
    expect(msgs).toContain('duplicate id "a"');
    expect(msgs).toContain("a node cannot be its own parent");
  });
  it("reports bad lanes", () => {
    const base = { version: 1, id: "x", nodes: [], edges: [] };
    expect(validateViewModel({ ...base, lanes: "no" }).map((i) => i.path)).toEqual(["lanes"]);
    const msgs = validateViewModel({
      ...base,
      lanes: [
        { id: "a", title: "A" },
        { id: "a", title: "A" },
        { id: 3, title: "B" },
      ],
    }).map((i) => `${i.path}: ${i.message}`);
    expect(msgs).toEqual([
      'lanes[1].id: duplicate id "a"',
      "lanes[2].id: must be a non-empty string",
    ]);
    expect(validateViewModel({ ...base, lanes: [{ id: "a", title: "A" }] })).toEqual([]);
  });
});

describe("validateViewModel sub-group lanes", () => {
  const base = (childLane?: string) => ({
    version: 1,
    id: "m",
    nodes: [
      { id: "g", kind: "group", title: "G", lane: "a" },
      { id: "c", kind: "step", title: "C", parent: "g", lane: childLane },
    ],
    edges: [],
  });

  it("accepts a child with no lane or the group's lane", () => {
    expect(validateViewModel(base())).toEqual([]);
    expect(validateViewModel(base("a"))).toEqual([]);
  });

  it("flags a child in a different lane than its group", () => {
    expect(validateViewModel(base("b"))).toEqual([
      { path: "nodes[1].lane", message: expect.stringContaining('"a"') },
    ]);
  });
});
