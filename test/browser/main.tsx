import { createRoot } from "react-dom/client";
import { GraphCanvas, type GraphCanvasHandle, type ViewModel } from "../../src";
import ElkWorker from "../../src/elk-worker?worker";
import "../../src/styles.css";

// Fixture page for the Playwright suite. Synthetic data only.
// Query: ?theme=light|dark, ?flow=animate|still|off (edgeFlow), ?lines (dashed and dotted edges), ?journey (route n0, n1, n4). `window.canvas` is the GraphCanvas ref handle.
declare global {
  interface Window {
    canvas: GraphCanvasHandle | null;
  }
}

const names = ["Receive", "Check", "Sort", "Pack", "Label", "Ship", "Notify", "Archive"];
const nodes: ViewModel["nodes"] = [];
const edges: ViewModel["edges"] = [];
// Three layers of a fan-out so the diagram is wide and tall, with a fixed size independent of fonts.
for (let i = 0; i < 24; i++) {
  nodes.push({
    id: `n${i}`,
    kind: "service",
    title: `${names[i % names.length]} ${Math.floor(i / names.length) + 1}`,
    subtitle: `Service ${String.fromCharCode(65 + (i % 26))}`,
    tags: i % 2 ? ["even"] : undefined,
  });
  if (i > 0)
    edges.push({
      id: `e${i}`,
      source: `n${i < 4 ? 0 : Math.floor((i - 1) / 3)}`,
      target: `n${i}`,
      tone: "bad",
    });
}
// n1 has e1 (incoming), e4 (dashed) and e5 (dotted).
if (new URLSearchParams(location.search).has("lines")) {
  edges[3].style = "dashed";
  edges[4].style = "dotted";
}
const model: ViewModel = { version: 1, id: "fixture", title: "Fixture", nodes, edges };

// Module-level so the props stay referentially stable.
const route = { steps: [{ node: "n0" }, { node: "n1" }, { node: "n4" }] };
const journey = new URLSearchParams(location.search).has("journey") ? route : undefined;
const workerFactory = () => new ElkWorker();
const colorOf = (tag: string) => (tag === "even" ? "var(--vw-tone-info)" : undefined);

const theme = new URLSearchParams(location.search).get("theme") === "dark" ? "dark" : "light";
const flowParam = new URLSearchParams(location.search).get("flow");
const edgeFlow = flowParam === "still" || flowParam === "off" ? flowParam : "animate";
const stage = document.getElementById("stage")!;
stage.dataset.theme = theme;
stage.style.colorScheme = theme;

createRoot(stage).render(
  <GraphCanvas
    ref={(handle) => {
      window.canvas = handle;
    }}
    model={model}
    workerFactory={workerFactory}
    colorOf={colorOf}
    edgeFlow={edgeFlow}
    journey={journey}
  />,
);
