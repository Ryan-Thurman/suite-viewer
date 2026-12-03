import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { syntheticModel } from "../../test/fixture";
import type { LayoutResult } from "../layout/types";
import { GraphCanvas } from "./GraphCanvas";
import { modelToFlow } from "./toFlow";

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
    expect(edges[0].style?.strokeDasharray).toBe("6 4");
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

  it("renders lane headers with titles and counts, and left/right handles for RIGHT lanes", async () => {
    const model = {
      version: 1 as const,
      id: "lanes",
      lanes: [
        { id: "build", title: "Build", hint: "Compile things" },
        { id: "ship", title: "Ship", subtitle: "Release" },
      ],
      nodes: [
        { id: "a", kind: "step", title: "Compile", lane: "build" },
        { id: "b", kind: "step", title: "Package", lane: "build" },
        { id: "c", kind: "step", title: "Publish", lane: "ship" },
      ],
      edges: [{ id: "e", source: "b", target: "c" }],
    };
    const { container } = render(
      <div style={{ width: 800, height: 600 }}>
        <GraphCanvas model={model} layout="lane" minimap={false} />
      </div>,
    );
    await waitFor(() => expect(container.querySelectorAll(".vw-lane").length).toBe(2));
    const titles = [...container.querySelectorAll(".vw-lane-title")].map((e) => e.textContent);
    expect(titles).toEqual(["Build2", "Ship1"]);
    expect(container.querySelector(".vw-lane-head")?.getAttribute("title")).toBe("Compile things");
    expect(container.querySelector(".vw-lane-subtitle")?.textContent).toBe("Release");
    expect(container.querySelectorAll(".vw-card").length).toBe(3);
    expect(container.querySelector(".react-flow__handle-left")).not.toBeNull();
    expect(container.querySelector(".react-flow__handle-top")).toBeNull();
  });
});
