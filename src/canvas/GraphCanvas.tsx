import {
  Background,
  Controls,
  type Edge,
  MiniMap,
  type Node,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { bandLayout } from "../layout/band";
import { createElkAdapter, type ElkWorkerFactory } from "../layout/elk";
import { laneLayout } from "../layout/lane";
import type { LayoutResult } from "../layout/types";
import type { Rect, VEdge, ViewModel, VNode } from "../model/types";
import { CardNode } from "./CardNode";
import { FrameNode } from "./FrameNode";
import { LaneNode } from "./LaneNode";
import { isFocusableNode, sortForTabOrder } from "./tabOrder";
import { type CardData, modelToFlow, resolveEdgeLabel, type ToFlowOptions } from "./toFlow";

const nodeTypes = { card: CardNode, frame: FrameNode, lane: LaneNode };

/** Key events from these elements belong to the element, not to the surrounding node. */
const INTERACTIVE = "button, a[href], input, select, textarea, [contenteditable]";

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
  /**
   * Overrides the keyboard Tab order of nodes. Default: reading order by position (row by row for
   * direction "DOWN", column by column for "RIGHT"). Frame bodies are never Tab stops (their
   * collapse toggles still are). Pass a stable function (module-level or `useCallback`): a new
   * function on every render re-sorts and re-creates the nodes.
   */
  tabOrder?: (a: VNode, b: VNode) => number;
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
  tabOrder,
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
  const { setCenter, getZoom } = useReactFlow();
  const focusRaf = useRef(0);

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

  // Tab order is DOM order, which follows this array order. Lane layouts default to RIGHT
  // (read lane by lane), matching laneLayout's own default.
  const readingDirection =
    model.layout?.direction ?? (layout === "lane" ? ("RIGHT" as const) : undefined);
  const ordered = useMemo(
    () => sortForTabOrder(flow.nodes, { direction: readingDirection, tabOrder }),
    [flow.nodes, readingDirection, tabOrder],
  );
  const nodes = useMemo(
    () =>
      ordered.map((n) => {
        const selected = n.id === selectedId;
        return isFocusableNode(n)
          ? { ...n, selected, domAttributes: { "aria-pressed": selected } }
          : { ...n, selected };
      }),
    [ordered, selectedId],
  );
  // Focusable nodes in Tab order, and their view-model nodes by id.
  const tabStops = useMemo(() => ordered.filter(isFocusableNode), [ordered]);
  const vnodeById = useMemo(
    () =>
      new Map(
        tabStops.map(
          (n) => [n.id, (n.data as Partial<CardData>).node] as [string, VNode | undefined],
        ),
      ),
    [tabStops],
  );

  useEffect(() => () => cancelAnimationFrame(focusRaf.current), []);

  // onlyRenderVisibleElements keeps off-screen nodes out of the DOM, so the browser cannot Tab to
  // them. When the next stop is not rendered, pan to it at the current zoom and focus it once it mounts.
  const focusStop = useCallback(
    (index: number) => {
      const target = tabStops[index];
      const root = rootRef.current;
      if (!target || !root) return;
      const find = () =>
        Array.from(root.querySelectorAll<HTMLElement>(".react-flow__node")).find(
          (el) => el.dataset.id === target.id,
        );
      setCenter(
        target.position.x + (target.width ?? target.initialWidth ?? 0) / 2,
        target.position.y + (target.height ?? target.initialHeight ?? 0) / 2,
        { zoom: getZoom() },
      );
      cancelAnimationFrame(focusRaf.current);
      let tries = 0;
      const attempt = () => {
        // Focus left the canvas since the Tab (for example a click elsewhere): do not steal it back.
        if (!root.contains(document.activeElement)) return;
        const el = find();
        if (el) el.focus();
        else if (++tries < 30) focusRaf.current = requestAnimationFrame(attempt);
      };
      attempt();
    },
    [tabStops, setCenter, getZoom],
  );

  const onKeyDown = (ev: React.KeyboardEvent) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>(".react-flow__node");
    const id = el?.dataset.id;
    // Frames and unknown nodes are not Tab stops and do not open.
    if (!el || id === undefined || !vnodeById.has(id)) return;

    if (ev.key === "Tab") {
      if (ev.target !== el || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const next = tabStops.findIndex((n) => n.id === id) + (ev.shiftKey ? -1 : 1);
      if (next < 0 || next >= tabStops.length) return; // leave the canvas
      const present = el.parentElement?.querySelector(
        `[data-id="${CSS.escape(tabStops[next].id)}"]`,
      );
      if (present) return; // the browser's Tab already lands on it
      ev.preventDefault();
      focusStop(next);
      return;
    }

    if (ev.key !== "Enter" && ev.key !== " ") return;
    // Enter or Space on a button inside a node (the frame toggle) belongs to that button.
    if (ev.target !== el && (ev.target as HTMLElement).closest(INTERACTIVE)) return;
    ev.preventDefault(); // Space must not scroll the page
    const vnode = vnodeById.get(id);
    if (vnode) onOpen?.(vnode);
  };

  const edges = useMemo(
    () =>
      flow.edges.map((e) => {
        const edge = (e.data as { edge?: VEdge } | undefined)?.edge;
        return edge && hover && (e.source === hover || e.target === hover)
          ? { ...e, label: resolveEdgeLabel(edge, edgeLabels, true) }
          : e;
      }),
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
        onKeyDown={onKeyDown}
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
