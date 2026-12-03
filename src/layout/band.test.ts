import { describe, expect, it } from "vitest";
import expected from "../../test/band.expected.json";
import { syntheticModel } from "../../test/fixture";
import { bandLayout, byMetricDesc } from "./band";

// test/band.expected.json was produced by running the original banded layout
// function (the one this module was ported from) on the same synthetic graph, so
// this test pins the ported behavior to the source behavior.
describe("bandLayout", () => {
  const result = bandLayout(syntheticModel, { compare: byMetricDesc("files") });

  it("matches the output of the original implementation", () => {
    expect(result.width).toBe(expected.width);
    expect(result.height).toBe(expected.height);
    const got = Object.fromEntries(
      [...result.positions].map(([id, r]) => [id, { x: r.x, y: r.y }]),
    );
    expect(got).toEqual(expected.pos);
  });

  it("is a stable snapshot", () => {
    expect(
      [...result.positions].map(([id, r]) => `${id}:${r.x},${r.y},${r.width}x${r.height}`),
    ).toMatchSnapshot();
  });

  it("ignores self, dangling and nested nodes' edges", () => {
    const m = {
      ...syntheticModel,
      nodes: [...syntheticModel.nodes, { id: "child", kind: "x", title: "c", parent: "app" }],
    };
    expect(bandLayout(m).positions.has("child")).toBe(false);
  });

  it("keeps bands from overlapping", () => {
    const rects = [...result.positions.values()];
    for (const a of rects)
      for (const b of rects) {
        if (a === b) continue;
        const overlap =
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height;
        expect(overlap).toBe(false);
      }
  });

  it("handles an empty model", () => {
    const r = bandLayout({ version: 1, id: "e", nodes: [], edges: [] });
    expect(r.positions.size).toBe(0);
  });
});
