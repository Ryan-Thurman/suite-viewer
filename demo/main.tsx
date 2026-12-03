import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { GraphCanvas, type VNode } from "../src";
import ElkWorker from "../src/elk-worker?worker";
import "../src/styles.css";
import { demoModel, tagColors } from "./model";

const workerFactory = () => new ElkWorker();
const colorOf = (tag: string) => tagColors[tag];

function App() {
  const [layout, setLayout] = useState<"elk" | "band">("elk");
  const [sel, setSel] = useState<VNode | null>(null);
  return (
    <>
      <div className="bar">
        <strong>suite-viewer demo</strong>
        <label>
          layout{" "}
          <select value={layout} onChange={(e) => setLayout(e.target.value as "elk" | "band")}>
            <option value="elk">elk</option>
            <option value="band">band</option>
          </select>
        </label>
        <span>selected: {sel?.title ?? "none"}</span>
      </div>
      <div className="stage">
        <GraphCanvas
          model={demoModel}
          layout={layout}
          workerFactory={workerFactory}
          colorOf={colorOf}
          onSelect={setSel}
          selectedId={sel?.id}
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
