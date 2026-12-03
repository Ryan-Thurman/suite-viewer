import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { MarkerType } from "@xyflow/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { syntheticModel } from "../../test/fixture";
import type { LayoutResult } from "../layout/types";
import type { ViewModel } from "../model/types";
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

describe("modelToFlow lanes", () => {
  const lanes = [
    {
      lane: { id: "a", title: "A" },
      rect: { x: 0, y: 0, width: 300, height: 400 },
      count: 1,
      headerSize: 64,
    },
  ];
  const m = {
    version: 1 as const,
    id: "m",
    nodes: [{ id: "n", kind: "x", title: "N", lane: "a" }],
    edges: [],
  };
  const positions = new Map([["n", { x: 16, y: 80, width: 200, height: 100 }]]);

  it("emits inert background lane nodes", () => {
    const { nodes } = modelToFlow(m, {
      positions,
      width: 300,
      height: 400,
      lanes,
      laneDirection: "DOWN",
    });
    const lane = nodes.find((n) => n.type === "lane")!;
    expect(lane.zIndex).toBe(-2);
    expect(lane.selectable).toBe(false);
    expect(lane.draggable).toBe(false);
    expect((nodes.find((n) => n.type === "card")!.data as { vertical: boolean }).vertical).toBe(
      true,
    );
  });

  it("uses the lane direction for card handles and tolerates no lanes", () => {
    const right = modelToFlow(m, { positions, width: 1, height: 1, lanes, laneDirection: "RIGHT" });
    expect(
      (right.nodes.find((n) => n.type === "card")!.data as { vertical: boolean }).vertical,
    ).toBe(false);
    const none = modelToFlow(m, {
      positions,
      width: 1,
      height: 1,
      lanes: [],
      laneDirection: "RIGHT",
    });
    expect(none.nodes.map((n) => n.type)).toEqual(["card"]);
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
    // Tab order reads lane by lane (column-major) when the model sets no direction.
    const order = [...container.querySelectorAll(".vw-card-title")].map((e) => e.textContent);
    expect(order).toEqual(["Compile", "Package", "Publish"]);
  });
});

describe("GraphCanvas keyboard", () => {
  // Deliberately listed out of reading order; "preset" layout uses these positions.
  const model: ViewModel = {
    version: 1,
    id: "kb",
    nodes: [
      {
        id: "stage",
        kind: "group",
        title: "Stage",
        position: { x: 0, y: 0 },
        size: { width: 700, height: 400 },
      },
      {
        id: "c",
        kind: "step",
        title: "Charge",
        subtitle: "billing",
        parent: "stage",
        position: { x: 20, y: 200 },
      },
      { id: "b", kind: "step", title: "Ship", parent: "stage", position: { x: 300, y: 40 } },
      { id: "a", kind: "step", title: "Checkout", parent: "stage", position: { x: 20, y: 40 } },
    ],
    edges: [],
  };
  const setup = async (props: Partial<Parameters<typeof GraphCanvas>[0]> = {}) => {
    const view = render(
      <div style={{ width: 800, height: 600 }}>
        <GraphCanvas model={model} layout="preset" minimap={false} {...props} />
      </div>,
    );
    await waitFor(() =>
      expect(view.container.querySelectorAll(".react-flow__node").length).toBe(4),
    );
    const wrapper = (id: string) =>
      view.container.querySelector<HTMLElement>(
        `.react-flow__node[data-id="${id}"]`,
      ) as HTMLElement;
    return { ...view, wrapper };
  };

  it("renders card wrappers in reading order with role and name, frames not focusable", async () => {
    const { container, wrapper } = await setup({ selectedId: "b" });
    const order = [...container.querySelectorAll<HTMLElement>(".react-flow__node")].map(
      (el) => el.dataset.id,
    );
    expect(order).toEqual(["stage", "a", "b", "c"]);
    expect(wrapper("a").getAttribute("role")).toBe("button");
    expect(wrapper("a").getAttribute("aria-label")).toBe("Checkout");
    expect(wrapper("c").getAttribute("aria-label")).toBe("Charge, billing");
    expect(wrapper("a").getAttribute("tabindex")).toBe("0");
    expect(wrapper("a").getAttribute("aria-pressed")).toBe("false");
    expect(wrapper("b").getAttribute("aria-pressed")).toBe("true");
    expect(wrapper("stage").getAttribute("tabindex")).toBeNull();
  });

  it("honors a custom tabOrder", async () => {
    const { container } = await setup({ tabOrder: (x, y) => y.id.localeCompare(x.id) });
    const order = [...container.querySelectorAll<HTMLElement>(".react-flow__node")].map(
      (el) => el.dataset.id,
    );
    expect(order).toEqual(["stage", "c", "b", "a"]);
  });

  it("opens the focused node on Enter and Space, and prevents page scroll on Space", async () => {
    const onOpen = vi.fn();
    const { wrapper } = await setup({ onOpen });
    wrapper("b").focus();
    fireEvent.keyDown(wrapper("b"), { key: "Enter" });
    expect(onOpen).toHaveBeenLastCalledWith(expect.objectContaining({ id: "b" }));
    const space = fireEvent.keyDown(wrapper("c"), { key: " " });
    expect(space).toBe(false); // defaultPrevented
    expect(onOpen).toHaveBeenLastCalledWith(expect.objectContaining({ id: "c" }));
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it("does not open from the frame toggle, which still toggles", async () => {
    const onOpen = vi.fn();
    const { container, wrapper } = await setup({ onOpen });
    const toggle = container.querySelector<HTMLElement>(".vw-frame-toggle") as HTMLElement;
    fireEvent.keyDown(toggle, { key: "Enter" });
    fireEvent.keyDown(wrapper("stage"), { key: "Enter" });
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(container.querySelector(".vw-frame[data-collapsed='true']")).not.toBeNull(),
    );
  });

  it("leaves Tab to the browser when the next stop is rendered or the canvas edge is reached", async () => {
    const { wrapper } = await setup();
    expect(fireEvent.keyDown(wrapper("a"), { key: "Tab" })).toBe(true);
    expect(fireEvent.keyDown(wrapper("c"), { key: "Tab" })).toBe(true);
    expect(fireEvent.keyDown(wrapper("a"), { key: "Tab", shiftKey: true })).toBe(true);
  });

  it("Tab pans to and focuses the next stop when it is not rendered", async () => {
    const { wrapper } = await setup();
    const next = wrapper("b");
    const parent = next.parentElement as HTMLElement;
    next.remove(); // stands in for a node virtualized away by onlyRenderVisibleElements
    wrapper("a").focus();
    expect(fireEvent.keyDown(wrapper("a"), { key: "Tab" })).toBe(false);
    parent.appendChild(next); // it mounts after the pan
    await waitFor(() => expect(document.activeElement).toBe(next));
  });

  it("does not steal focus after it left the canvas during a pending Tab pan", async () => {
    const { wrapper } = await setup();
    const next = wrapper("b");
    const parent = next.parentElement as HTMLElement;
    next.remove();
    wrapper("a").focus();
    expect(fireEvent.keyDown(wrapper("a"), { key: "Tab" })).toBe(false);
    const outside = document.body.appendChild(document.createElement("button"));
    outside.focus();
    parent.appendChild(next);
    await new Promise((r) => setTimeout(r, 100));
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });
});
