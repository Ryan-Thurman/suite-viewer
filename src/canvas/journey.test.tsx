import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { Edge, Node } from "@xyflow/react";
import { useMemo } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Journey } from "../model/journey";
import type { ViewModel } from "../model/types";
import { GraphCanvas } from "./GraphCanvas";
import { applyOverlay } from "./overlay";

// Records the canvas's pans; everything else of React Flow is real.
const setCenter = vi.hoisted(() => vi.fn());
vi.mock("@xyflow/react", async (importOriginal) => {
  const real = await importOriginal<typeof import("@xyflow/react")>();
  return {
    ...real,
    useReactFlow: () => {
      const rf = real.useReactFlow();
      return useMemo(() => ({ ...rf, setCenter }), [rf]);
    },
  };
});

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
  vi.unstubAllGlobals();
  setCenter.mockClear();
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
    expect(getByLabelText("Previous step").getAttribute("aria-disabled")).toBe("true");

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
    expect(getByLabelText("Next step").getAttribute("aria-disabled")).toBe("true");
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

  const region = (root: HTMLElement) => root.querySelector<HTMLElement>(".vw-journey-step");
  const active = (root: HTMLElement, id: string) =>
    waitFor(() => expect(nodeEl(root, id)?.className).toContain("vw-journey-active"));
  const sleep = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

  it("keeps playing while the parent re-renders with a new onJourneyStep each time", async () => {
    const steps: number[] = [];
    const inline = () => wrap({ journeyInterval: 100, onJourneyStep: (i) => steps.push(i) });
    const { container, getByLabelText, rerender } = render(inline());
    await active(container, "a");
    fireEvent.click(getByLabelText("Play"));
    for (let i = 0; i < 10; i++) {
      await sleep(40);
      rerender(inline());
    }
    expect(steps.length).toBeGreaterThan(0);
  });

  it("keeps the end buttons focusable and makes them do nothing", async () => {
    const steps: number[] = [];
    const { container, getByLabelText } = render(wrap({ onJourneyStep: (i) => steps.push(i) }));
    await active(container, "a");
    const previous = getByLabelText("Previous step") as HTMLButtonElement;
    const next = getByLabelText("Next step") as HTMLButtonElement;
    fireEvent.click(previous);
    expect(steps).toEqual([]);
    next.focus();
    fireEvent.click(next);
    fireEvent.click(next);
    fireEvent.click(next);
    expect(steps).toEqual([1, 2]);
    expect([previous.disabled, next.disabled]).toEqual([false, false]);
    expect(document.activeElement).toBe(next);
  });

  it("has an atomic live region that exists before its first step", async () => {
    const server = document.createElement("div");
    server.innerHTML = renderToStaticMarkup(wrap());
    expect(region(server)?.textContent).toBe("");

    const { container, rerender } = render(wrap({ journey: undefined }));
    const before = region(container);
    expect(before?.getAttribute("aria-live")).toBe("polite");
    expect(before?.getAttribute("aria-atomic")).toBe("true");
    expect(before?.textContent).toBe("");
    rerender(wrap());
    await waitFor(() => expect(before?.textContent).toContain("Alpha"));
    expect(region(container)).toBe(before);
  });

  it("pans to each step, with no animation under prefers-reduced-motion", async () => {
    const durations = () => setCenter.mock.calls.map((c) => c[2].duration);
    const first = render(wrap());
    await waitFor(() => expect(durations()).toEqual([300]));
    fireEvent.click(first.getByLabelText("Next step"));
    await waitFor(() => expect(durations()).toEqual([300, 300]));
    // The band layout puts b after a, so the pan moved.
    expect(setCenter.mock.calls[1].slice(0, 2)).not.toEqual(setCenter.mock.calls[0].slice(0, 2));
    cleanup();
    setCenter.mockClear();

    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
    }));
    const second = render(wrap({ journeyInterval: 10 }));
    await waitFor(() => expect(durations()).toEqual([0]));
    fireEvent.click(second.getByLabelText("Play"));
    await waitFor(() => expect(durations()).toEqual([0, 0, 0]));
  });

  it("starts a new journey at its first step, stopped", async () => {
    const { container, getByLabelText, rerender } = render(wrap({ journeyInterval: 5000 }));
    await active(container, "a");
    fireEvent.click(getByLabelText("Next step"));
    fireEvent.click(getByLabelText("Play"));
    await active(container, "b");
    rerender(wrap({ journeyInterval: 5000, journey: { steps: [...journey.steps] } }));
    await active(container, "a");
    expect(region(container)?.textContent).toContain("1 / 3");
    expect(getByLabelText("Play")).not.toBeNull();
  });

  it("pauses, and replays from the start once at the end", async () => {
    const steps: number[] = [];
    const { container, getByLabelText } = render(
      wrap({ journeyInterval: 30, onJourneyStep: (i) => steps.push(i) }),
    );
    await active(container, "a");
    fireEvent.click(getByLabelText("Play"));
    fireEvent.click(getByLabelText("Pause"));
    await sleep(90);
    expect(steps).toEqual([]);
    fireEvent.click(getByLabelText("Play"));
    await waitFor(() => expect(steps).toEqual([1, 2]));
    await waitFor(() => expect(getByLabelText("Play")).not.toBeNull());
    fireEvent.click(getByLabelText("Play"));
    await waitFor(() => expect(steps).toEqual([1, 2, 0, 1, 2]));
  });

  it("shows a step inside a collapsed frame on the frame", async () => {
    const framed: ViewModel = {
      version: 1,
      id: "f",
      nodes: [
        { id: "a", kind: "x", title: "Alpha" },
        { id: "g", kind: "group", title: "Group", collapsed: true },
        { id: "b", kind: "x", title: "Beta", parent: "g" },
      ],
      edges: [],
    };
    const { container } = render(
      wrap({ model: framed, journey: { steps: [{ node: "b" }, { node: "a" }] } }),
    );
    await active(container, "g");
    expect(nodeEl(container, "g")?.getAttribute("aria-current")).toBe("step");
    expect(region(container)?.textContent).toContain("Beta");
  });

  it("survives a model change that removes the active node", async () => {
    // No step labels, so the panel has to fall back from the missing title to the node id.
    const unlabeled = { steps: [{ node: "a" }, { node: "b" }, { node: "c" }] };
    const { container, getByLabelText, rerender } = render(wrap({ journey: unlabeled }));
    await active(container, "a");
    fireEvent.click(getByLabelText("Next step"));
    await active(container, "b");
    const without = { ...model, nodes: model.nodes.filter((x) => x.id !== "b"), edges: [] };
    rerender(wrap({ model: without, journey: unlabeled }));
    await waitFor(() => expect(nodeEl(container, "b")).toBeNull());
    expect(container.querySelector(".vw-journey-active")).toBeNull();
    expect(container.querySelector("[aria-current]")).toBeNull();
    expect(region(container)?.textContent).toContain("2 / 3 b");
    fireEvent.click(getByLabelText("Next step"));
    await active(container, "more");
  });
});
