import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { Edge, Node } from "@xyflow/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Journey } from "../model/journey";
import type { ViewModel } from "../model/types";
import { GraphCanvas } from "./GraphCanvas";
import { applyOverlay } from "./overlay";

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
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const n = (id: string): Node => ({
  id,
  position: { x: 0, y: 0 },
  data: { node: { id, kind: "x", title: id } },
});
const e = (id: string, source: string, target: string): Edge => ({ id, source, target });
const flow = {
  nodes: ["a", "b", "c", "d", "more"].map(n),
  edges: [e("ab", "a", "b"), e("bc", "b", "c"), e("ac", "a", "c"), e("cm", "c", "more")],
};
const classOf = (items: { id: string; className?: string }[], id: string) =>
  items.find((i) => i.id === id)?.className;

describe("applyOverlay journey", () => {
  it("marks route, visited and active nodes and edges, and dims the rest", () => {
    const r = applyOverlay(flow, {
      journey: { nodes: ["a", "b", "c"], edges: [undefined, "ab", undefined], step: 1 },
    });
    expect(classOf(r.nodes, "a")).toBe("vw-journey vw-journey-visited");
    expect(classOf(r.nodes, "b")).toBe("vw-journey vw-journey-visited vw-journey-active");
    expect(classOf(r.nodes, "c")).toBe("vw-journey");
    expect(classOf(r.nodes, "d")).toBe("vw-dim");
    expect(classOf(r.edges, "ab")).toBe("vw-journey vw-journey-visited vw-journey-active");
    // No edge id for step 2: the drawn edge between b and c stands in.
    expect(classOf(r.edges, "bc")).toBe("vw-journey");
    // Both ends are on the route, but the edge is not.
    expect(classOf(r.edges, "ac")).toBe("vw-dim");
    expect(classOf(r.edges, "cm")).toBe("vw-dim");
  });

  it("skips undrawn steps, keeps a revisited node at its most advanced state", () => {
    const r = applyOverlay(flow, {
      journey: { nodes: ["a", undefined, "more", "a"], edges: [], step: 3 },
    });
    expect(classOf(r.nodes, "a")).toBe("vw-journey vw-journey-visited vw-journey-active");
    expect(classOf(r.nodes, "more")).toBe("vw-journey vw-journey-visited");
    expect(classOf(r.edges, "cm")).toBe("vw-dim");
  });

  it("lets highlightIds decide dimming while the route keeps its classes", () => {
    const r = applyOverlay(flow, {
      highlightIds: ["a", "b", "c", "d"],
      journey: { nodes: ["a", "b"], edges: [], step: 0 },
    });
    expect(classOf(r.nodes, "d")).toBeUndefined();
    expect(classOf(r.edges, "ab")).toBe("vw-journey");
    expect(classOf(r.edges, "ac")).toBeUndefined();
    expect(classOf(r.edges, "cm")).toBe("vw-dim");
  });

  it("does nothing for an empty journey", () => {
    expect(applyOverlay(flow, { journey: { nodes: [], edges: [], step: 0 } })).toBe(flow);
  });
});

describe("GraphCanvas journey", () => {
  const model: ViewModel = {
    version: 1,
    id: "j",
    nodes: [
      { id: "a", kind: "x", title: "Alpha" },
      { id: "b", kind: "x", title: "Beta" },
      { id: "c", kind: "x", title: "Gamma" },
      { id: "more", kind: "more", title: "", moreOf: ["c"] },
    ],
    edges: [
      { id: "ab", source: "a", target: "b" },
      { id: "bc", source: "b", target: "c" },
    ],
  };
  const journey: Journey = {
    steps: [
      { node: "a", detail: "start.ts:1" },
      { node: "b", label: "Second stop" },
      { node: "c", edge: "bc" },
    ],
  };
  const nodeEl = (root: HTMLElement, id: string) =>
    root.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
  const wrap = (props: Partial<React.ComponentProps<typeof GraphCanvas>> = {}) => (
    <div style={{ width: 800, height: 600 }}>
      <GraphCanvas model={model} layout="band" minimap={false} journey={journey} {...props} />
    </div>
  );

  it("steps with the panel, marks the active node, and shows hidden steps on their more node", async () => {
    const steps: number[] = [];
    const { container, getByLabelText, getByText } = render(
      wrap({ onJourneyStep: (i) => steps.push(i) }),
    );
    await waitFor(() => expect(nodeEl(container, "a")).not.toBeNull());
    await waitFor(() => expect(nodeEl(container, "a")?.className).toContain("vw-journey-active"));
    expect(nodeEl(container, "a")?.getAttribute("aria-current")).toBe("step");
    expect(getByText("start.ts:1")).not.toBeNull();
    expect(container.querySelector(".vw-journey-step")?.textContent).toContain("1 / 3");
    expect(container.querySelector(".vw-journey-step")?.textContent).toContain("Alpha");
    expect((getByLabelText("Previous step") as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(getByLabelText("Next step"));
    await waitFor(() => expect(nodeEl(container, "b")?.className).toContain("vw-journey-active"));
    expect(nodeEl(container, "a")?.getAttribute("aria-current")).toBeNull();
    expect(container.querySelector(".vw-journey-step")?.textContent).toContain("Second stop");

    fireEvent.click(getByLabelText("Next step"));
    // c is hidden in the "+1 more" node, which stands in for it.
    await waitFor(() =>
      expect(nodeEl(container, "more")?.className).toContain("vw-journey-active"),
    );
    expect(container.querySelector(".vw-journey-step")?.textContent).toContain("Gamma");
    expect((getByLabelText("Next step") as HTMLButtonElement).disabled).toBe(true);
    expect(steps).toEqual([1, 2]);
  });

  it("follows a controlled journeyStep and hides the panel on request", async () => {
    const { container, rerender } = render(wrap({ journeyStep: 1, journeyControls: false }));
    await waitFor(() => expect(nodeEl(container, "b")?.className).toContain("vw-journey-active"));
    expect(container.querySelector(".vw-journey-panel")).toBeNull();
    rerender(wrap({ journeyStep: 0, journeyControls: false }));
    await waitFor(() => expect(nodeEl(container, "a")?.className).toContain("vw-journey-active"));
  });

  it("plays to the end and stops", async () => {
    const steps: number[] = [];
    const { container, getByLabelText } = render(
      wrap({ journeyInterval: 10, onJourneyStep: (i) => steps.push(i) }),
    );
    await waitFor(() => expect(nodeEl(container, "a")).not.toBeNull());
    fireEvent.click(getByLabelText("Play"));
    await waitFor(() => expect(steps).toEqual([1, 2]));
    await waitFor(() => expect(getByLabelText("Play")).not.toBeNull());
  });

  it("renders no journey classes without a journey", async () => {
    const { container } = render(wrap({ journey: undefined }));
    await waitFor(() => expect(nodeEl(container, "a")).not.toBeNull());
    expect(container.querySelector(".vw-journey")).toBeNull();
    expect(container.querySelector(".vw-journey-panel")).toBeNull();
  });
});
