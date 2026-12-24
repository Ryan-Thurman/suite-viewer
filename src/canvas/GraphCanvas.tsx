import {
  Background,
  Controls,
  type Edge,
  MiniMap,
  type Node,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import {
  forwardRef,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { bandLayout } from "../layout/band";
import { createElkAdapter, type ElkWorkerFactory } from "../layout/elk";
import { laneLayout } from "../layout/lane";
import type { LayoutResult } from "../layout/types";
import { type Journey, resolveJourneyEdges } from "../model/journey";
import { applyMoreNodes } from "../model/more";
import type { Rect, ViewModel, VNode } from "../model/types";
import { CardNode } from "./CardNode";
import { type ExportOptions, toPng, toSvg } from "./export";
import { FLOW_EDGE_TYPE, FlowEdge } from "./FlowEdge";
import { FrameNode } from "./FrameNode";
import { focusEdges } from "./focusEdges";
import { LaneNode } from "./LaneNode";
import { MoreNode } from "./MoreNode";
import { applyOverlay, type JourneyOverlay, type OverlayOptions } from "./overlay";
import { isFocusableNode, sortForTabOrder } from "./tabOrder";
import { type CardData, modelToFlow, type ToFlowOptions } from "./toFlow";
import { ReleaseNodeContext } from "./useReleaseOnUnmount";

const nodeTypes = { card: CardNode, frame: FrameNode, lane: LaneNode, more: MoreNode };
const edgeTypes = { [FLOW_EDGE_TYPE]: FlowEdge };

/** Key events from these elements belong to the element, not to the surrounding node. */
const INTERACTIVE = "button, a[href], input, select, textarea, [contenteditable]";

export interface GraphCanvasProps {
  /**
   * Keep this referentially stable: when the object identity changes, the collapsed groups and
   * the expanded "+N more" nodes reset to the model's defaults.
   */
  model: ViewModel;
  /**
   * "elk": layered ELK; "band": banded DAG grid; "lane": labeled lanes (`model.lanes`, `node.lane`)
   * in model order, with sub-groups; "lane-elk": the same lanes, but ELK partitioning orders the
   * steps by their edges (top-level nodes only, no sub-groups); "preset": use node.position and
   * node.size.
   */
  layout?: "elk" | "band" | "lane" | "lane-elk" | "preset";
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
  /**
   * A route or flow to walk through (`findRoute`, or steps from your own data). Its nodes and edges
   * get `vw-journey` classes, the rest is dimmed (unless `highlightIds` is set), and the view pans to
   * the active step. A step whose node is hidden in a "+N more" node or a collapsed frame shows on
   * that node. Changing it does not re-run the layout. Memoize it: a new object resets the step to 0
   * and stops playback.
   */
  journey?: Journey;
  /** Active step index (controlled). Without it the canvas keeps its own, reset to 0 per journey. */
  journeyStep?: number;
  /** The step controls (or playback) moved to another step. */
  onJourneyStep?: (index: number) => void;
  /** Shows the step panel (previous, play, next, step label) while a journey is set. Default true. */
  journeyControls?: boolean;
  /** Milliseconds per step when playing. Default 1500. */
  journeyInterval?: number;
  colorOf?: ToFlowOptions["colorOf"];
  edgeLabels?: ToFlowOptions["edgeLabels"];
  /**
   * The one-hop edges of the hovered or keyboard-focused node. "animate" (default): a dash flows
   * from source to target, in one color for edges leaving the node and another for edges arriving
   * at it. "still": the same colors as translucent halos without motion. "off": no flow. Motion
   * runs only while a node has hover or keyboard focus (`:focus-visible`), and
   * `prefers-reduced-motion: reduce` always shows the still variant. Edges on the route of a
   * `journey` take no flow.
   */
  edgeFlow?: "animate" | "still" | "off";
  minimap?: boolean;
  controls?: boolean;
  className?: string;
  /** Receives the imperative export handle. */
  ref?: Ref<GraphCanvasHandle>;
}

/** Imperative API of `GraphCanvas`, available through its `ref`. */
export interface GraphCanvasHandle {
  /**
   * SVG data URL of the canvas. "diagram" scope temporarily renders every node (the canvas only renders
   * visible ones), waits a few frames, captures, then restores.
   */
  toSvg(options?: Omit<ExportOptions, "bounds">): Promise<string>;
  /** PNG data URL of the canvas. Same scope handling as `toSvg`. */
  toPng(options?: Omit<ExportOptions, "bounds">): Promise<string>;
  /** Fits the whole diagram into the view. */
  fitView(): void;
}

/** Mouse clicks focus a node too; only keyboard focus counts. Engines without the selector count all. */
export function isFocusVisible(el: Element): boolean {
  try {
    return el.matches(":focus-visible");
  } catch {
    return true;
  }
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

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

/** Step label: its own label, else the node title, else the node id. */
function journeyLabel(journey: Journey, index: number, model: ViewModel): string {
  const s = journey.steps[index];
  if (!s) return "";
  return s.label ?? model.nodes.find((n) => n.id === s.node)?.title ?? s.node;
}

function Inner({
  handleRef,
  model,
  layout = "elk",
  workerFactory,
  onSelect,
  onOpen,
  tabOrder,
  selectedId,
  highlightIds,
  nodeClassName,
  onExpandMore,
  journey,
  journeyStep,
  onJourneyStep,
  journeyControls = true,
  journeyInterval = 1500,
  colorOf,
  edgeLabels = "hover",
  edgeFlow = "animate",
  minimap = true,
  controls = true,
}: Omit<GraphCanvasProps, "ref"> & { handleRef?: Ref<GraphCanvasHandle> }) {
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () => new Set(model.nodes.filter((n) => n.collapsed).map((n) => n.id)),
  );
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [flow, setFlow] = useState<{ nodes: Node[]; edges: Edge[] }>({ nodes: [], edges: [] });
  const [hover, setHover] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [renderAll, setRenderAll] = useState(false);
  const renderAllCount = useRef(0); // overlapping diagram exports share one render-all window
  const rootRef = useRef<HTMLDivElement>(null);
  const rf = useReactFlow();
  const { setCenter, getZoom } = rf;
  const focusRaf = useRef(0);

  useImperativeHandle(handleRef, () => {
    const run = async (
      fn: typeof toSvg,
      options: Omit<ExportOptions, "bounds"> = {},
    ): Promise<string> => {
      const root = rootRef.current;
      if (!root) throw new Error("suite-viewer: canvas is not mounted");
      if (options.scope !== "diagram") return fn(root, options);
      // onlyRenderVisibleElements leaves off-screen nodes out of the DOM: render all for the capture.
      renderAllCount.current++;
      setRenderAll(true);
      try {
        await nextFrame();
        await nextFrame();
        const bounds = rf.getNodesBounds(rf.getNodes().filter((n) => !n.hidden));
        return await fn(root, { ...options, bounds });
      } finally {
        renderAllCount.current--;
        setRenderAll(renderAllCount.current > 0);
      }
    };
    return {
      toSvg: (o) => run(toSvg, o),
      toPng: (o) => run(toPng, o),
      fitView: () => void rf.fitView(),
    };
  }, [rf]);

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
          : layout === "lane-elk"
            ? await adapter.layoutLanes(effective)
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

  // Journey step: controlled by journeyStep, otherwise local and reset when the journey changes.
  const [ownStep, setOwnStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [stepsOf, setStepsOf] = useState(journey);
  if (stepsOf !== journey) {
    // Adjusting state during render: React re-renders at once, before effects run.
    setStepsOf(journey);
    setOwnStep(0);
    setPlaying(false);
  }
  // In a ref so that an inline callback does not restart the autoplay timer on every parent render.
  const stepListener = useRef(onJourneyStep);
  useEffect(() => {
    stepListener.current = onJourneyStep;
  });
  const stepCount = journey?.steps.length ?? 0;
  const step = Math.max(0, Math.min(stepCount - 1, journeyStep ?? ownStep));
  const goTo = useCallback(
    (index: number) => {
      const next = Math.max(0, Math.min(stepCount - 1, index));
      setOwnStep(next);
      stepListener.current?.(next);
    },
    [stepCount],
  );
  useEffect(() => {
    if (!playing) return;
    if (step >= stepCount - 1) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => goTo(step + 1), journeyInterval);
    return () => clearTimeout(t);
  }, [playing, step, stepCount, journeyInterval, goTo]);

  // Each step's node mapped to the node drawn for it: itself, the "+N more" node hiding it, or the
  // nearest drawn ancestor (a collapsed frame).
  const journeyEdges = useMemo(
    () => (journey ? resolveJourneyEdges(model, journey) : []),
    [model, journey],
  );
  const journeyNodes = useMemo(() => {
    if (!journey) return [];
    const drawn = new Set(flow.nodes.map((n) => n.id));
    const parentOf = new Map(model.nodes.map((n) => [n.id, n.parent]));
    const owner = new Map<string, string>();
    for (const n of effective.nodes) for (const m of n.moreOf ?? []) owner.set(m, n.id);
    return journey.steps.map(({ node }) => {
      for (let cur: string | undefined = node; cur !== undefined; cur = parentOf.get(cur)) {
        if (drawn.has(cur)) return cur;
        const more = owner.get(cur);
        if (more && drawn.has(more)) return more;
      }
      return undefined;
    });
  }, [journey, flow.nodes, model.nodes, effective.nodes]);
  const journeyOverlay = useMemo<JourneyOverlay | undefined>(
    () => (journey ? { nodes: journeyNodes, edges: journeyEdges, step } : undefined),
    [journey, journeyNodes, journeyEdges, step],
  );

  // Highlight and caller classes are a mapping step after layout: changing them never re-lays out.
  const overlaid = useMemo(
    () =>
      applyOverlay(flow, {
        highlightIds,
        nodeClassName,
        modelNodes: effective.nodes,
        journey: journeyOverlay,
      }),
    [flow, highlightIds, nodeClassName, effective.nodes, journeyOverlay],
  );
  // Tab order is DOM order, which follows this array order. Lane layouts default to RIGHT
  // (read lane by lane), matching laneLayout's own default.
  const readingDirection =
    model.layout?.direction ??
    (layout === "lane" || layout === "lane-elk" ? ("RIGHT" as const) : undefined);
  const ordered = useMemo(
    () => sortForTabOrder(overlaid.nodes, { direction: readingDirection, tabOrder }),
    [overlaid.nodes, readingDirection, tabOrder],
  );
  const activeId = journey ? journeyNodes[step] : undefined;
  const nodes = useMemo(
    () =>
      ordered.map((n) => {
        const selected = n.id === selectedId;
        const current = n.id === activeId ? { "aria-current": "step" as const } : undefined;
        return isFocusableNode(n)
          ? { ...n, selected, domAttributes: { "aria-pressed": selected, ...current } }
          : { ...n, selected, ...(current && { domAttributes: current }) };
      }),
    [ordered, selectedId, activeId],
  );

  // Pan to the active step once per journey and step, as soon as its node is laid out.
  const panned = useRef<{ journey?: Journey; step: number; id?: string }>({ step: -1 });
  useEffect(() => {
    if (!journey || activeId === undefined) return;
    const last = panned.current;
    if (last.journey === journey && last.step === step && last.id === activeId) return;
    const target = flow.nodes.find((n) => n.id === activeId);
    if (!target) return;
    panned.current = { journey, step, id: activeId };
    // Absolute position: walk up through parent frames.
    let x = target.position.x;
    let y = target.position.y;
    for (let p = target.parentId; p; ) {
      const parent = flow.nodes.find((n) => n.id === p);
      if (!parent) break;
      x += parent.position.x;
      y += parent.position.y;
      p = parent.parentId;
    }
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    void setCenter(
      x + (target.width ?? target.initialWidth ?? 0) / 2,
      y + (target.height ?? target.initialHeight ?? 0) / 2,
      { zoom: getZoom(), duration: still ? 0 : 300 },
    );
  }, [journey, step, activeId, flow.nodes, setCenter, getZoom]);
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
    if (vnode?.kind === "more") expandMore(vnode);
    else if (vnode) onOpen?.(vnode);
  };

  // Keyboard focus on a card counts like hover: it reveals labels and drives the edge flow.
  // Only Tab stops take either, so a frame or lane under the pointer does not hide the focused card.
  const onFocus = (ev: React.FocusEvent) => {
    const target = ev.target as HTMLElement;
    const id = target.closest<HTMLElement>(".react-flow__node")?.dataset.id;
    setFocused(id !== undefined && vnodeById.has(id) && isFocusVisible(target) ? id : null);
  };
  const onBlur = (ev: React.FocusEvent) => {
    if (!rootRef.current?.contains(ev.relatedTarget as globalThis.Node | null)) setFocused(null);
  };

  const release = useCallback((id: string) => {
    setHover((prev) => (prev === id ? null : prev));
    setFocused((prev) => (prev === id ? null : prev));
  }, []);

  // The pointer wins over keyboard focus.
  const active = hover ?? focused;
  const edges = useMemo(
    () => focusEdges(overlaid.edges, active, { edgeLabels, edgeFlow }),
    [overlaid.edges, edgeLabels, edgeFlow, active],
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

  // A live region announces changes, not what it mounts with: it mounts empty, ahead of any journey.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const shown = mounted && stepCount > 0 ? journey : undefined;

  return (
    <div
      className="vw-root"
      ref={rootRef}
      data-edge-flow={edgeFlow}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      <ReleaseNodeContext.Provider value={release}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          nodesDraggable={false}
          nodesConnectable={false}
          fitView
          minZoom={0.05}
          onlyRenderVisibleElements={!renderAll}
          onNodeClick={(_, n) => {
            const node = (n.data as Partial<CardData>).node;
            if (node?.kind === "more") return expandMore(node);
            onSelect?.(node ?? null);
          }}
          onPaneClick={() => onSelect?.(null)}
          onNodeMouseEnter={(_, n) => setHover(vnodeById.has(n.id) ? n.id : null)}
          onNodeMouseLeave={() => setHover(null)}
          onNodeDoubleClick={(_, n) => {
            const node = (n.data as Partial<CardData>).node;
            if (node && node.kind !== "more") onOpen?.(node);
          }}
          onKeyDown={onKeyDown}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={24} color="var(--vw-dot)" />
          {controls && <Controls showInteractive={false} />}
          {minimap && (
            <MiniMap pannable zoomable nodeColor={minimapColor} maskColor="transparent" />
          )}
          {journeyControls && (
            <Panel position="top-center" className={shown ? "vw-journey-panel" : undefined}>
              {shown && (
                <>
                  {/* aria-disabled, not disabled: a disabled button drops keyboard focus. */}
                  <button
                    type="button"
                    aria-label="Previous step"
                    aria-disabled={step === 0}
                    onClick={() => {
                      if (step === 0) return;
                      setPlaying(false);
                      goTo(step - 1);
                    }}
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    aria-label={playing ? "Pause" : "Play"}
                    onClick={() => {
                      if (!playing && step >= stepCount - 1) goTo(0);
                      setPlaying(!playing);
                    }}
                  >
                    {playing ? "❚❚" : "▶"}
                  </button>
                  <button
                    type="button"
                    aria-label="Next step"
                    aria-disabled={step >= stepCount - 1}
                    onClick={() => {
                      if (step >= stepCount - 1) return;
                      setPlaying(false);
                      goTo(step + 1);
                    }}
                  >
                    ›
                  </button>
                </>
              )}
              <span className="vw-journey-step" aria-live="polite" aria-atomic="true">
                {shown && (
                  <>
                    <span className="vw-journey-count">
                      {step + 1} / {stepCount}
                    </span>{" "}
                    {journeyLabel(shown, step, model)}
                    {shown.steps[step]?.detail && (
                      <span className="vw-journey-detail">{shown.steps[step].detail}</span>
                    )}
                  </>
                )}
              </span>
            </Panel>
          )}
        </ReactFlow>
      </ReleaseNodeContext.Provider>
    </div>
  );
}

/**
 * Renders a view model on React Flow. Import "suite-viewer/styles.css" once. Pass a `ref` to get a
 * `GraphCanvasHandle` for SVG and PNG export.
 */
export const GraphCanvas = forwardRef<GraphCanvasHandle, Omit<GraphCanvasProps, "ref">>(
  function GraphCanvas(props, ref) {
    return (
      <ReactFlowProvider>
        <Inner {...props} handleRef={ref} />
      </ReactFlowProvider>
    );
  },
);
