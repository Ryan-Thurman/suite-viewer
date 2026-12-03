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
import type { LayoutResult } from "../layout/types";
import { applyMoreNodes } from "../model/more";
import type { Rect, ViewModel, VNode } from "../model/types";
import { CardNode } from "./CardNode";
import { FrameNode } from "./FrameNode";
import { MoreNode } from "./MoreNode";
import { applyOverlay, type OverlayOptions } from "./overlay";
import { type CardData, modelToFlow, type ToFlowOptions } from "./toFlow";

const nodeTypes = { card: CardNode, frame: FrameNode, more: MoreNode };

export interface GraphCanvasProps {
  /**
   * Keep this referentially stable: when the object identity changes, the collapsed groups and
   * the expanded "+N more" nodes reset to the model's defaults.
   */
  model: ViewModel;
  /** "elk": layered ELK; "band": banded DAG grid; "preset": use node.position and node.size. */
  layout?: "elk" | "band" | "preset";
  /** Runs ELK in a Web Worker. Without it ELK runs on the main thread. */
  workerFactory?: ElkWorkerFactory;
  onSelect?: (node: VNode | null) => void;
  /** Enter or Space on a focused node. */
  onOpen?: (node: VNode) => void;
  selectedId?: string;
  /**
   * Ids to keep at full strength: every other card and every edge without both endpoints in the
   * set gets the class `vw-dim`. A frame is dimmed unless it or a descendant is highlighted; a
   * "+N more" node counts as highlighted when any of its `moreOf` ids is. Unset or empty: no dimming.
   * Changing it does not re-run the layout.
   */
  highlightIds?: OverlayOptions["highlightIds"];
  /** Extra class per node, for state such as path or selected. Merged with existing classes; no relayout. */
  nodeClassName?: OverlayOptions["nodeClassName"];
  /** A "+N more" node was clicked (or Enter/Space) and its members are now shown. */
  onExpandMore?: (node: VNode) => void;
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
  highlightIds,
  nodeClassName,
  onExpandMore,
  colorOf,
  edgeLabels = "hover",
  minimap = true,
  controls = true,
}: GraphCanvasProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () => new Set(model.nodes.filter((n) => n.collapsed).map((n) => n.id)),
  );
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [flow, setFlow] = useState<{ nodes: Node[]; edges: Edge[] }>({ nodes: [], edges: [] });
  const [hover, setHover] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // Model changes reset the collapsed set to the model's defaults.
  useEffect(() => {
    setCollapsed(new Set(model.nodes.filter((n) => n.collapsed).map((n) => n.id)));
    setExpanded((prev) => (prev.size ? new Set() : prev));
  }, [model]);

  const expandMore = useCallback(
    (node: VNode) => {
      setExpanded((prev) => new Set(prev).add(node.id));
      onExpandMore?.(node);
    },
    [onExpandMore],
  );
  const moreModel = useMemo(() => applyMoreNodes(model, expanded), [model, expanded]);

  const toggle = useCallback((id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const effective = useMemo<ViewModel>(
    () => ({
      ...moreModel,
      nodes: moreModel.nodes.map((n) => ({ ...n, collapsed: collapsed.has(n.id) })),
    }),
    [moreModel, collapsed],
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
            : presetLayout(effective);
      if (live) setFlow(modelToFlow(effective, result, opts));
    })().catch((err) => console.error("suite-viewer: layout failed", err));
    return () => {
      live = false;
    };
  }, [effective, layout, adapter, colorOf, edgeLabels, toggle, model.layout?.direction]);

  const overlaid = useMemo(
    () => applyOverlay(flow, { highlightIds, nodeClassName, modelNodes: effective.nodes }),
    [flow, highlightIds, nodeClassName, effective.nodes],
  );
  const nodes = useMemo(
    () => overlaid.nodes.map((n) => ({ ...n, selected: n.id === selectedId })),
    [overlaid.nodes, selectedId],
  );
  const edges = useMemo(
    () =>
      overlaid.edges.map((e) =>
        edgeLabels === "hover" && hover && (e.source === hover || e.target === hover)
          ? { ...e, label: (e.data as { label?: string } | undefined)?.label }
          : e,
      ),
    [overlaid.edges, edgeLabels, hover],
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
        onNodeClick={(_, n) => {
          const node = (n.data as Partial<CardData>).node;
          if (node?.kind === "more") return expandMore(node);
          onSelect?.(node ?? null);
        }}
        onPaneClick={() => onSelect?.(null)}
        onNodeMouseEnter={(_, n) => setHover(n.id)}
        onNodeMouseLeave={() => setHover(null)}
        onNodeDoubleClick={(_, n) => {
          const node = (n.data as Partial<CardData>).node;
          if (node && node.kind !== "more") onOpen?.(node);
        }}
        onKeyDown={(ev) => {
          if (ev.key !== "Enter" && ev.key !== " ") return;
          const el = (ev.target as HTMLElement).closest<HTMLElement>(".react-flow__node");
          const node = nodes.find((n) => n.id === el?.dataset.id);
          const vnode = (node?.data as Partial<CardData> | undefined)?.node;
          if (vnode?.kind === "more") {
            ev.preventDefault();
            expandMore(vnode);
          } else if (vnode) onOpen?.(vnode);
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
