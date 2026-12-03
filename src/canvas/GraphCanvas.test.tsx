import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { syntheticModel } from "../../test/fixture";
import type { LayoutResult } from "../layout/types";
import { GraphCanvas } from "./GraphCanvas";
import { applyOverlay } from "./overlay";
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
});

describe("applyOverlay", () => {
  const layout: LayoutResult = {
    positions: new Map([
      ["frame", { x: 0, y: 0, width: 500, height: 300 }],
      ["a", { x: 10, y: 10, width: 200, height: 100 }],
      ["b", { x: 10, y: 150, width: 200, height: 100 }],
      ["c", { x: 600, y: 0, width: 200, height: 100 }],
      ["d", { x: 600, y: 150, width: 200, height: 100 }],
    ]),
    width: 800,
    height: 300,
  };
  const model = {
    version: 1 as const,
    id: "m",
    nodes: [
      { id: "frame", kind: "group", title: "F" },
      { id: "a", kind: "x", title: "A", parent: "frame" },
      { id: "b", kind: "x", title: "B", parent: "frame" },
      { id: "c", kind: "x", title: "C" },
      { id: "d", kind: "x", title: "D" },
    ],
    edges: [
      { id: "ab", source: "a", target: "b", style: "dashed" as const },
      { id: "ac", source: "a", target: "c" },
      { id: "cd", source: "c", target: "d" },
    ],
  };
  const flow = modelToFlow(model, layout);
  const dimmed = (r: { nodes: { id: string; className?: string }[] }) =>
    r.nodes.filter((n) => n.className?.includes("vw-dim")).map((n) => n.id);

  it("does nothing without or with an empty highlight set", () => {
    expect(applyOverlay(flow, {})).toBe(flow);
    expect(applyOverlay(flow, { highlightIds: [] })).toBe(flow);
    expect(applyOverlay(flow, { highlightIds: new Set() })).toBe(flow);
  });

  it("dims cards and edges outside the set, and keeps frames with a lit descendant", () => {
    const r = applyOverlay(flow, { highlightIds: new Set(["a", "b", "c"]) });
    expect(dimmed(r)).toEqual(["d"]);
    expect(r.edges.filter((e) => e.className?.includes("vw-dim")).map((e) => e.id)).toEqual(["cd"]);
    // existing edge class is kept
    expect(r.edges.find((e) => e.id === "ab")?.className).toBe("vw-edge-dashed");
    expect(dimmed(applyOverlay(flow, { highlightIds: ["c"] }))).toEqual(["frame", "a", "b", "d"]);
  });

  it("merges nodeClassName with existing and dim classes without mutating the input", () => {
    const withClass = {
      ...flow,
      nodes: flow.nodes.map((n) => (n.id === "d" ? { ...n, className: "mine" } : n)),
    };
    const r = applyOverlay(withClass, {
      highlightIds: ["a"],
      nodeClassName: (n) => (n.id === "d" ? "path" : undefined),
    });
    expect(r.nodes.find((n) => n.id === "d")?.className).toBe("mine vw-dim path");
    expect(withClass.nodes.find((n) => n.id === "d")?.className).toBe("mine");
    expect(r.nodes.find((n) => n.id === "a")?.className).toBeUndefined();
  });
});

describe("GraphCanvas more node", () => {
  const model = {
    version: 1 as const,
    id: "more",
    nodes: [
      { id: "root", kind: "x", title: "Root" },
      { id: "m1", kind: "x", title: "Member One" },
      { id: "m2", kind: "x", title: "Member Two" },
      { id: "more", kind: "more", title: "", moreOf: ["m1", "m2"] },
    ],
    edges: [
      { id: "e1", source: "root", target: "m1" },
      { id: "e2", source: "root", target: "m2" },
      { id: "e3", source: "root", target: "more" },
    ],
  };

  it("shows +N more, expands on click without selecting, and restores members", async () => {
    let selected = 0;
    let expandedNode: string | undefined;
    const { container, queryByText, getByText } = render(
      <div style={{ width: 800, height: 600 }}>
        <GraphCanvas
          model={model}
          layout="band"
          minimap={false}
          onSelect={() => selected++}
          onExpandMore={(n) => {
            expandedNode = n.id;
          }}
        />
      </div>,
    );
    await waitFor(() => expect(getByText("+2 more")).not.toBeNull());
    expect(queryByText("Member One")).toBeNull();
    fireEvent.click(getByText("+2 more"));
    await waitFor(() => expect(queryByText("Member One")).not.toBeNull());
    expect(queryByText("Member Two")).not.toBeNull();
    expect(container.querySelector(".vw-more")).toBeNull();
    expect(expandedNode).toBe("more");
    expect(selected).toBe(0);
  });

  it.each(["Enter", " "])("expands on key %j without calling onOpen", async (key) => {
    let opened = 0;
    const { container, getByText, queryByText } = render(
      <div style={{ width: 800, height: 600 }}>
        <GraphCanvas model={model} layout="band" minimap={false} onOpen={() => opened++} />
      </div>,
    );
    await waitFor(() => expect(getByText("+2 more")).not.toBeNull());
    const el = getByText("+2 more").closest(".react-flow__node") as HTMLElement;
    const ev = fireEvent.keyDown(el, { key });
    expect(ev).toBe(false); // preventDefault was called
    await waitFor(() => expect(queryByText("Member One")).not.toBeNull());
    expect(container.querySelector(".vw-more")).toBeNull();
    expect(opened).toBe(0);
  });
});
