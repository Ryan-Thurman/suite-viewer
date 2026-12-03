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
});
