import { StrictMode, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { GraphCanvas, type GraphCanvasHandle, type VNode } from "../src";
import ElkWorker from "../src/elk-worker?worker";
import "../src/styles.css";
import { demoModel, partitionModel, pipelineModel, subgroupModel, tagColors } from "./model";

// Module-level so the props stay referentially stable across renders.
const workerFactory = () => new ElkWorker();
const colorOf = (tag: string) => tagColors[tag];
const models = {
  services: demoModel,
  pipeline: pipelineModel,
  "pipeline sub-groups": subgroupModel,
  "pipeline elk": partitionModel,
};

type View = keyof typeof models;
type Layout = "elk" | "band";
type Scope = "viewport" | "diagram";

/** Downloads a data URL through a temporary link. */
function download(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
}

function App() {
  const [view, setView] = useState<View>("services");
  const [serviceLayout, setServiceLayout] = useState<Layout>("elk");
  const [sel, setSel] = useState<VNode | null>(null);
  const [highlight, setHighlight] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope>("viewport");
  const [message, setMessage] = useState<string | null>(null);
  const canvas = useRef<GraphCanvasHandle>(null);

  const model = models[view];
  const layout =
    view === "services" ? serviceLayout : view === "pipeline elk" ? "lane-elk" : "lane";

  // The selected node plus its direct neighbours, for the highlight checkbox.
  const highlightIds = useMemo(() => {
    if (!highlight || !sel) return undefined;
    // A "+N more" node stands for its members: their edges were re-routed to it.
    const self = new Set([sel.id, ...(sel.moreOf ?? [])]);
    const ids = new Set(self);
    for (const e of model.edges) {
      if (self.has(e.source)) ids.add(e.target);
      if (self.has(e.target)) ids.add(e.source);
    }
    return ids;
  }, [highlight, sel, model]);

  const changeView = (next: View) => {
    setView(next);
    setSel(null);
    setOpened(null);
  };

  const exportAs = (kind: "svg" | "png") => {
    const handle = canvas.current;
    if (!handle) return;
    setMessage(null);
    const request =
      kind === "svg" ? handle.toSvg({ scope }) : handle.toPng({ scope, pixelRatio: 2 });
    request
      .then((href) => download(href, `${model.id}-${scope}.${kind}`))
      .catch((err: unknown) => setMessage(err instanceof Error ? err.message : String(err)));
  };

  return (
    <>
      <div className="bar">
        <strong>suite-viewer demo</strong>
        <label>
          view{" "}
          <select value={view} onChange={(e) => changeView(e.target.value as View)}>
            <option value="services">services</option>
            <option value="pipeline">pipeline</option>
            <option value="pipeline sub-groups">pipeline sub-groups</option>
            <option value="pipeline elk">pipeline elk</option>
          </select>
        </label>
        {view === "services" && (
          <label>
            layout{" "}
            <select
              value={serviceLayout}
              onChange={(e) => setServiceLayout(e.target.value as Layout)}
            >
              <option value="elk">elk</option>
              <option value="band">band</option>
            </select>
          </label>
        )}
        <label>
          <input
            type="checkbox"
            checked={highlight}
            onChange={(e) => setHighlight(e.target.checked)}
          />{" "}
          highlight
        </label>
        <label>
          scope{" "}
          <select value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
            <option value="viewport">viewport</option>
            <option value="diagram">diagram</option>
          </select>
        </label>
        <button type="button" onClick={() => exportAs("svg")}>
          Export SVG
        </button>
        <button type="button" onClick={() => exportAs("png")}>
          Export PNG
        </button>
        <span>selected: {sel?.title ?? "none"}</span>
        <span>last opened: {opened ?? "none"}</span>
        <span className="hint">Tab to move, Enter to open</span>
        {message && <span className="error">{message}</span>}
      </div>
      <div className="stage">
        <GraphCanvas
          ref={canvas}
          model={model}
          layout={layout}
          workerFactory={workerFactory}
          colorOf={colorOf}
          onSelect={setSel}
          onOpen={(node) => setOpened(node.title)}
          selectedId={sel?.id}
          highlightIds={highlightIds}
        />
      </div>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
