import { cleanup, render, waitFor } from "@testing-library/react";
import { MarkerType } from "@xyflow/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { syntheticModel } from "../../test/fixture";
import type { LayoutResult } from "../layout/types";
import { GraphCanvas } from "./GraphCanvas";
import { modelToFlow, resolveEdgeLabel } from "./toFlow";

beforeAll(() => {
  class RO {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  // jsdom lacks the browser APIs React Flow measures with.
  // biome-ignore lint/suspicious/noExplicitAny: test shims
  (globalThis as any).ResizeObserver = RO;
  // biome-ignore lint/suspicious/noExplicitAny: test shims
  (globalThis as any).DOMMatrixReadOnly = class {
    m22 = 1;
  };
});
afterEach(cleanup);

describe("modelToFlow", () => {
  const layout: LayoutResult = {
    positions: new Map([
      ["a", { x: 0, y: 0, width: 200, height: 100 }],
      ["b", { x: 0, y: 200, width: 200, height: 100 }],
    ]),
    width: 200,
    height: 300,
  };
  const model = {
    version: 1 as const,
    id: "m",
    nodes: [
      { id: "a", kind: "x", title: "A", tags: ["t"] },
      { id: "b", kind: "x", title: "B" },
      { id: "hidden", kind: "x", title: "H" },
    ],
    edges: [
      { id: "1", source: "a", target: "b", tone: "bad" as const, style: "dashed" as const },
      { id: "2", source: "a", target: "hidden" },
    ],
  };

  it("drops nodes without a position and their edges, and routes color through tokens", () => {
    const { nodes, edges } = modelToFlow(model, layout, { colorOf: (t) => `var(--tag-${t})` });
    expect(nodes.map((n) => n.id)).toEqual(["a", "b"]);
    expect((nodes[0].data as { color?: string }).color).toBe("var(--tag-t)");
    expect(nodes[0].initialWidth).toBe(200);
    expect(edges.map((x) => x.id)).toEqual(["1"]);
    expect(edges[0].style?.stroke).toBe("var(--vw-tone-bad)");
    expect(edges[0].style?.strokeDasharray).toBeUndefined();
    expect(edges[0].className).toBe("vw-edge vw-edge-dashed");
  });

  it("derives classes, arrows, labels and dimming from edge fields", () => {
    const lay: LayoutResult = {
      positions: new Map([
        ["a", { x: 0, y: 0, width: 10, height: 10 }],
        ["b", { x: 0, y: 50, width: 10, height: 10 }],
      ]),
      width: 10,
      height: 60,
    };
    const e = (id: string, extra: object) => ({
      id,
      source: "a",
      target: "b",
      label: id,
      ...extra,
    });
    const m = {
      version: 1 as const,
      id: "m",
      nodes: [
        { id: "a", kind: "x", title: "A" },
        { id: "b", kind: "x", title: "B" },
      ],
      edges: [
        e("plain", {}),
        e("dot", { style: "dotted", dimmed: true }),
        e("both", { direction: "both", arrow: "open" }),
        e("none", { direction: "none" }),
        e("open", { arrow: "open" }),
        e("always", { labelVisibility: "always" }),
      ],
    };
    const by = (opts: Parameters<typeof modelToFlow>[2]) =>
      Object.fromEntries(modelToFlow(m, lay, opts).edges.map((x) => [x.id, x]));
    const f = by({ edgeLabels: "hover" });
    expect(f.plain.className).toBe("vw-edge");
    expect(f.dot.className).toBe("vw-edge vw-edge-dotted vw-dim");
    expect(f.plain.markerEnd).toMatchObject({ type: MarkerType.ArrowClosed });
    expect(f.plain.markerStart).toBeUndefined();
    expect(f.open.markerEnd).toMatchObject({ type: MarkerType.Arrow });
    expect(f.both.markerStart).toMatchObject({ type: MarkerType.Arrow, color: "var(--vw-edge)" });
    expect(f.both.markerEnd).toMatchObject({ type: MarkerType.Arrow });
    expect(f.none.markerEnd).toBeUndefined();
    expect(f.none.markerStart).toBeUndefined();
    // labels: hover mode hides unless overridden; "all" shows all; "none" hides all.
    expect(f.plain.label).toBeUndefined();
    expect(f.always.label).toBe("always");
    expect(by({ edgeLabels: "all" }).plain.label).toBe("plain");
    const none = by({ edgeLabels: "none" });
    expect(none.plain.label).toBeUndefined();
    expect(none.always.label).toBeUndefined();
    expect(resolveEdgeLabel(m.edges[0], "hover", true)).toBe("plain");
    expect(resolveEdgeLabel(m.edges[0], "none", true)).toBeUndefined();
  });
});

describe("GraphCanvas", () => {
  it("renders one card per top-level node with the band layout", async () => {
    const { container } = render(
      <div style={{ width: 800, height: 600 }}>
        <GraphCanvas model={syntheticModel} layout="band" minimap={false} />
      </div>,
    );
    await waitFor(() =>
      expect(container.querySelectorAll(".react-flow__node").length).toBeGreaterThan(0),
    );
    expect(container.querySelector(".vw-root")).not.toBeNull();
    expect(container.querySelector(".vw-card-title")?.textContent).toBeTruthy();
  });
});
