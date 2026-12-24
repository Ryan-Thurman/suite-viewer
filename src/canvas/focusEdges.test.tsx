import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import { type Edge, type EdgeProps, Position } from "@xyflow/react";
import { beforeAll, describe, expect, it } from "vitest";
import type { VEdge } from "../model/types";
import { FLOW_EDGE_TYPE, FlowEdge } from "./FlowEdge";
import { focusEdges } from "./focusEdges";

const edge = (id: string, source: string, target: string): Edge => {
  const e: VEdge = { id, source, target, label: id };
  return { id, source, target, data: { edge: e, label: id }, className: "vw-edge" };
};
// a → b, c → a, b → c, a → a
const edges = [
  edge("ab", "a", "b"),
  edge("ca", "c", "a"),
  edge("bc", "b", "c"),
  edge("aa", "a", "a"),
];
const byId = (list: Edge[]) => new Map(list.map((e) => [e.id, e]));

describe("focusEdges", () => {
  it("returns the edges unchanged when no node is active", () => {
    expect(focusEdges(edges, null)).toBe(edges);
  });

  it("gives the one-hop edges the flow edge, out for leaving and in for arriving", () => {
    const out = byId(focusEdges(edges, "a", { edgeLabels: "hover" }));
    expect(out.get("ab")).toMatchObject({
      type: FLOW_EDGE_TYPE,
      label: "ab",
      data: { flow: "out" },
    });
    expect(out.get("ca")).toMatchObject({
      type: FLOW_EDGE_TYPE,
      label: "ca",
      data: { flow: "in" },
    });
    expect(out.get("aa")?.data?.flow).toBe("out");
    expect(out.get("ab")?.className).toBe("vw-edge vw-edge-flowing");
    expect(out.get("ab")?.data?.edge).toBe(edges[0].data?.edge);
    expect(out.get("bc")).toBe(edges[2]);
  });

  it("leaves journey route edges without flow, their label still revealed", () => {
    const route = { ...edges[0], className: "vw-edge vw-journey vw-journey-visited" };
    const out = byId(focusEdges([route, edges[1]], "a", { edgeLabels: "hover" }));
    expect(out.get("ab")?.type).toBeUndefined();
    expect(out.get("ab")?.label).toBe("ab");
    expect(out.get("ab")?.className).toBe(route.className);
    expect(out.get("ca")?.type).toBe(FLOW_EDGE_TYPE);
  });

  it('"still" keeps the flow edge (CSS stops the motion); "off" only reveals labels', () => {
    expect(byId(focusEdges(edges, "a", { edgeFlow: "still" })).get("ab")?.type).toBe(
      FLOW_EDGE_TYPE,
    );
    const off = byId(focusEdges(edges, "a", { edgeLabels: "hover", edgeFlow: "off" }));
    expect(off.get("ab")?.type).toBeUndefined();
    expect(off.get("ab")?.data?.flow).toBeUndefined();
    expect(off.get("ab")?.label).toBe("ab");
  });
});

describe("FlowEdge", () => {
  beforeAll(() => {
    // jsdom has no SVG layout; EdgeText measures its label with getBBox.
    // biome-ignore lint/suspicious/noExplicitAny: test shim
    (SVGElement.prototype as any).getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
  });
  const props = (flow?: "out" | "in") =>
    ({
      id: "e",
      source: "a",
      target: "b",
      sourceX: 0,
      sourceY: 0,
      targetX: 100,
      targetY: 100,
      sourcePosition: Position.Bottom,
      targetPosition: Position.Top,
      label: "calls",
      style: { strokeWidth: 2 },
      data: flow && { flow },
    }) as unknown as EdgeProps;

  it("draws a pathLength=1 overlay on the same path, below the label", () => {
    const { container } = render(
      <svg>
        <title>edge</title>
        <FlowEdge {...props("in")} />
      </svg>,
    );
    const base = container.querySelector(".react-flow__edge-path");
    const overlay = container.querySelector(".vw-edge-flow");
    expect(overlay?.getAttribute("pathLength")).toBe("1");
    expect(overlay?.classList.contains("vw-edge-flow-in")).toBe(true);
    expect(overlay?.getAttribute("d")).toBe(base?.getAttribute("d"));
    const label = container.querySelector(".react-flow__edge-textwrapper");
    expect(label).not.toBeNull();
    // The label comes after the overlay in paint order.
    expect(overlay?.compareDocumentPosition(label as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("draws no overlay without a flow", () => {
    const { container } = render(
      <svg>
        <title>edge</title>
        <FlowEdge {...props()} />
      </svg>,
    );
    expect(container.querySelector(".vw-edge-flow")).toBeNull();
  });
});

describe("edge flow styles", () => {
  const css = readFileSync(resolve(__dirname, "../styles.css"), "utf8");
  it("stops the motion for the still setting and for prefers-reduced-motion", () => {
    expect(css).toMatch(/\[data-edge-flow="still"\] \.vw-edge-flow \{[^}]*animation: none/);
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.vw-root \.vw-edge-flow \{[^}]*animation: none/,
    );
  });
});
