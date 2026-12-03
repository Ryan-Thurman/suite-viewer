import type { Node } from "@xyflow/react";
import { describe, expect, it } from "vitest";
import { sortForTabOrder } from "./tabOrder";

const n = (id: string, x: number, y: number, extra: Partial<Node> = {}): Node => ({
  id,
  position: { x, y },
  data: { node: { id, kind: "x", title: id } },
  ...extra,
});
const ids = (nodes: Node[]) => nodes.map((x) => x.id);

describe("sortForTabOrder", () => {
  const grid = [n("d", 200, 100), n("b", 200, 0), n("c", 0, 100), n("a", 0, 0)];

  it("is row-major for DOWN", () => {
    expect(ids(sortForTabOrder(grid, { direction: "DOWN" }))).toEqual(["a", "b", "c", "d"]);
  });

  it("is column-major for RIGHT", () => {
    expect(ids(sortForTabOrder(grid, { direction: "RIGHT" }))).toEqual(["a", "c", "b", "d"]);
  });

  it("treats nearly aligned nodes as one row", () => {
    const nodes = [n("right", 200, 4), n("left", 0, 10), n("below", 100, 120)];
    expect(ids(sortForTabOrder(nodes))).toEqual(["left", "right", "below"]);
    expect(ids(sortForTabOrder(nodes, { tolerance: 0 }))).toEqual(["right", "left", "below"]);
  });

  it("keeps non-focusable frames first, in their original order, without mutating the input", () => {
    const nodes = [n("b", 0, 100), n("f", 0, 0, { focusable: false, zIndex: -1 }), n("a", 0, 0)];
    const out = sortForTabOrder(nodes);
    expect(ids(out)).toEqual(["f", "a", "b"]);
    expect(out[0].zIndex).toBe(-1);
    expect(ids(nodes)).toEqual(["b", "f", "a"]);
  });

  it("uses a custom tabOrder over the view-model nodes", () => {
    const out = sortForTabOrder(grid, { tabOrder: (a, b) => b.id.localeCompare(a.id) });
    expect(ids(out)).toEqual(["d", "c", "b", "a"]);
  });
});
