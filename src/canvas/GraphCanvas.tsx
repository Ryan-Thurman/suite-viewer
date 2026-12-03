import {
  Background,
  Controls,
  type Edge,
  MiniMap,
  type Node,
  ReactFlow,
  ReactFlowProvider,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { bandLayout } from "../layout/band";
import { createElkAdapter, type ElkWorkerFactory } from "../layout/elk";
import { laneLayout } from "../layout/lane";
import type { LayoutResult } from "../layout/types";
import type { Rect, ViewModel, VNode } from "../model/types";
import { CardNode } from "./CardNode";
import { FrameNode } from "./FrameNode";
import { LaneNode } from "./LaneNode";
import { type CardData, modelToFlow, type ToFlowOptions } from "./toFlow";

const nodeTypes = { card: CardNode, frame: FrameNode, lane: LaneNode };

export interface GraphCanvasProps {
  model: ViewModel;
  /**
   * "elk": layered ELK; "band": banded DAG grid; "lane": labeled lanes (`model.lanes`, `node.lane`);
   * "preset": use node.position and node.size.
   */
  layout?: "elk" | "band" | "lane" | "preset";
  /** Runs ELK in a Web Worker. Without it ELK runs on the main thread. */
  workerFactory?: ElkWorkerFactory;
  onSelect?: (node: VNode | null) => void;
  /** Enter or Space on a focused node. */
  onOpen?: (node: VNode) => void;
  selectedId?: string;
  colorOf?: ToFlowOptions["colorOf"];
  edgeLabels?: ToFlowOptions["edgeLabels"];
  minimap?: boolean;
  controls?: boolean;
  className?: string;
}

function presetLayout(model: ViewModel): LayoutResult {
  const positions = new Map<string, Rect>();
  let width = 0;
  let height = 0;
  for (const n of model.nodes) {
    const w = n.size?.width ?? 240;
    const h = n.size?.height ?? 132;
    const x = n.position?.x ?? 0;
    const y = n.position?.y ?? 0;
    positions.set(n.id, { x, y, width: w, height: h });
    width = Math.max(width, x + w);
    height = Math.max(height, y + h);
  }
  return { positions, width, height };
}

function Inner({
  model,
  layout = "elk",
  workerFactory,
  onSelect,
  onOpen,
  selectedId,
  colorOf,
  edgeLabels = "hover",
  minimap = true,
  controls = true,
}: GraphCanvasProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () => new Set(model.nodes.filter((n) => n.collapsed).map((n) => n.id)),
  );
  const [flow, setFlow] = useState<{ nodes: Node[]; edges: Edge[] }>({ nodes: [], edges: [] });
  const [hover, setHover] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // Model changes reset the collapsed set to the model's defaults.
  useEffect(() => {
    setCollapsed(new Set(model.nodes.filter((n) => n.collapsed).map((n) => n.id)));
  }, [model]);

  const toggle = useCallback((id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const effective = useMemo<ViewModel>(
    () => ({ ...model, nodes: model.nodes.map((n) => ({ ...n, collapsed: collapsed.has(n.id) })) }),
    [model, collapsed],
  );

  const adapter = useMemo(() => createElkAdapter({ workerFactory }), [workerFactory]);
  useEffect(() => () => adapter.terminate(), [adapter]);

  useEffect(() => {
    let live = true;
    const opts: ToFlowOptions = {
      colorOf,
      edgeLabels,
      onToggleGroup: toggle,
      direction: model.layout?.direction,
    };
    (async () => {
      const result =
        layout === "elk"
          ? await adapter.layoutModel(effective)
          : layout === "band"
            ? bandLayout(effective)
            : layout === "lane"
              ? laneLayout(effective)
              : presetLayout(effective);
      if (live) setFlow(modelToFlow(effective, result, opts));
    })().catch((err) => console.error("suite-viewer: layout failed", err));
    return () => {
      live = false;
    };
  }, [effective, layout, adapter, colorOf, edgeLabels, toggle, model.layout?.direction]);

  const nodes = useMemo(
    () => flow.nodes.map((n) => ({ ...n, selected: n.id === selectedId })),
    [flow.nodes, selectedId],
  );
  const edges = useMemo(
    () =>
      flow.edges.map((e) =>
        edgeLabels === "hover" && hover && (e.source === hover || e.target === hover)
          ? { ...e, label: (e.data as { label?: string } | undefined)?.label }
          : e,
      ),
    [flow.edges, edgeLabels, hover],
  );

  // MiniMap fills do not resolve CSS variables reliably: read the live value once.
  const minimapColor = useCallback((n: Node) => {
    const el = rootRef.current;
    const d = n.data as Partial<CardData>;
    if (!el || !d.node) return "transparent";
    if (d.color) return d.color;
    const tone = d.node.tone ?? "neutral";
    return getComputedStyle(el).getPropertyValue(`--vw-tone-${tone}`).trim() || "#999";
  }, []);

  return (
    <div className="vw-root" ref={rootRef}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        nodesDraggable={false}
        nodesConnectable={false}
        fitView
        minZoom={0.05}
        onlyRenderVisibleElements
        onNodeClick={(_, n) => onSelect?.((n.data as Partial<CardData>).node ?? null)}
        onPaneClick={() => onSelect?.(null)}
        onNodeMouseEnter={(_, n) => setHover(n.id)}
        onNodeMouseLeave={() => setHover(null)}
        onNodeDoubleClick={(_, n) => {
          const node = (n.data as Partial<CardData>).node;
          if (node) onOpen?.(node);
        }}
        onKeyDown={(ev) => {
          if (ev.key !== "Enter" && ev.key !== " ") return;
          const el = (ev.target as HTMLElement).closest<HTMLElement>(".react-flow__node");
          const node = nodes.find((n) => n.id === el?.dataset.id);
          const vnode = (node?.data as Partial<CardData> | undefined)?.node;
          if (vnode) onOpen?.(vnode);
        }}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={24} color="var(--vw-dot)" />
        {controls && <Controls showInteractive={false} />}
        {minimap && <MiniMap pannable zoomable nodeColor={minimapColor} maskColor="transparent" />}
      </ReactFlow>
    </div>
  );
}

/** Renders a view model on React Flow. Import "suite-viewer/styles.css" once. */
export function GraphCanvas(props: GraphCanvasProps) {
  return (
    <ReactFlowProvider>
      <Inner {...props} />
    </ReactFlowProvider>
  );
}
