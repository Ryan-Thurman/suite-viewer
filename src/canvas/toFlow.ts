import { type Edge, MarkerType, type Node, Position } from "@xyflow/react";
import { pickHandleSide, positionToHandleId } from "../helpers/node-geometry";
import type { LaneBox, LayoutResult } from "../layout/types";
import type { Rect, Tone, VEdge, ViewModel, VLane, VNode } from "../model/types";

export interface CardData extends Record<string, unknown> {
  node: VNode;
  color?: string;
  vertical: boolean;
  /**
   * Lane layouts only: the handles this card needs (stable ids, see `positionToHandleId`). When
   * unset the card renders its default pair, following the flow axis.
   */
  handles?: CardHandle[];
}
export interface CardHandle {
  id: string;
  type: "source" | "target";
  position: Position;
}
export interface FrameData extends Record<string, unknown> {
  node: VNode;
  childCount: number;
  collapsed: boolean;
  color?: string;
  onToggle?: (id: string) => void;
}

export interface LaneData extends Record<string, unknown> {
  lane: VLane;
  /** Number of steps (nodes) in the lane. */
  count: number;
  /** RIGHT: lane is a column with a header on top. DOWN: lane is a row with a header on the left. */
  direction: "DOWN" | "RIGHT";
  /** Position in lane order; drives the alternating background. */
  index: number;
  /** Header thickness in px (height for RIGHT, width for DOWN). */
  headerSize: number;
}

export interface ToFlowOptions {
  /** Maps a tag (first tag wins) to a CSS color or `var(...)`. */
  colorOf?: (tag: string) => string | undefined;
  edgeLabels?: "all" | "hover" | "none";
  onToggleGroup?: (id: string) => void;
  direction?: "DOWN" | "RIGHT";
}

const toneVar = (tone: Tone | undefined) => (tone ? `var(--vw-tone-${tone})` : "var(--vw-edge)");

/** Visible text of a "+N more" node: its title, else "+N more" from `moreOf`. */
export const moreLabel = (n: VNode) => n.title || `+${n.moreOf?.length ?? 0} more`;

/** Accessible name of a focusable node; a "more" node is named by what it shows. */
const cardLabel = (n: VNode) =>
  n.kind === "more" ? moreLabel(n) : n.subtitle ? `${n.title}, ${n.subtitle}` : n.title;

const isFrameNode = (n: VNode, childCount: Map<string, number>) =>
  n.kind === "group" || (childCount.get(n.id) ?? 0) > 0;

const LANE_Z = -2; // below frames (-1) and cards

function laneNode(box: LaneBox, index: number, direction: "DOWN" | "RIGHT"): Node {
  const { rect } = box;
  return {
    id: `vw-lane:${box.lane.id}`,
    type: "lane",
    position: { x: rect.x, y: rect.y },
    width: rect.width,
    height: rect.height,
    initialWidth: rect.width,
    initialHeight: rect.height,
    zIndex: LANE_Z,
    selectable: false,
    focusable: false,
    draggable: false,
    data: {
      lane: box.lane,
      count: box.count,
      direction,
      index,
      headerSize: box.headerSize,
    } satisfies LaneData,
  };
}

/**
 * Lane layouts: explicit handle sides per edge. Edges between lanes follow the flow axis (RIGHT:
 * right to left, DOWN: bottom to top). Edges inside one lane run along the lane, between the
 * sides of the two steps that face each other, so they do not cross other steps.
 */
function laneHandles(
  edges: VEdge[],
  rects: Map<string, Rect>,
  lanes: LaneBox[],
  direction: "DOWN" | "RIGHT",
) {
  const laneOf = (r: Rect) => {
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    return lanes.findIndex(
      ({ rect: l }) => cx >= l.x && cx <= l.x + l.width && cy >= l.y && cy <= l.y + l.height,
    );
  };
  const [out, into] =
    direction === "RIGHT" ? [Position.Right, Position.Left] : [Position.Bottom, Position.Top];
  const needed = new Map<string, Map<string, CardHandle>>();
  const need = (nodeId: string, type: CardHandle["type"], position: Position) => {
    const id = positionToHandleId(position, type);
    const list = needed.get(nodeId) ?? new Map<string, CardHandle>();
    list.set(id, { id, type, position });
    needed.set(nodeId, list);
    return id;
  };
  const byEdge = new Map<string, { sourceHandle: string; targetHandle: string }>();
  for (const e of edges) {
    const s = rects.get(e.source);
    const t = rects.get(e.target);
    if (!s || !t) continue;
    const same = laneOf(s) === laneOf(t);
    byEdge.set(e.id, {
      sourceHandle: need(e.source, "source", same ? pickHandleSide(s, t) : out),
      targetHandle: need(e.target, "target", same ? pickHandleSide(t, s) : into),
    });
  }
  return { byEdge, handles: (id: string) => [...(needed.get(id)?.values() ?? [])] };
}

const markerType = (e: VEdge) => (e.arrow === "open" ? MarkerType.Arrow : MarkerType.ArrowClosed);

/** Dash patterns and dimming live in CSS (styles.css), keyed off these classes. */
const edgeClassName = (e: VEdge) =>
  ["vw-edge", e.style && e.style !== "solid" && `vw-edge-${e.style}`, e.dimmed && "vw-dim"]
    .filter(Boolean)
    .join(" ");

/**
 * The single place that decides whether an edge label is visible. `hovered`
 * means an endpoint of the edge is hovered; it reveals labels in "hover" mode.
 * Canvas mode "none" always hides; per-edge `labelVisibility: "always"` wins
 * over "hover".
 */
export function resolveEdgeLabel(
  edge: VEdge,
  mode: NonNullable<ToFlowOptions["edgeLabels"]> | undefined,
  hovered = false,
): string | undefined {
  if (mode === "none") return undefined;
  if (mode === "all" || edge.labelVisibility === "always" || hovered) return edge.label;
  return undefined;
}

/**
 * Converts a view model plus a layout into React Flow nodes and edges. Nodes
 * without a position in the layout (children of a collapsed group, or outside
 * what the layout covers) are dropped, and so are edges touching them.
 * Frames are plain absolutely positioned nodes behind their children, not React
 * Flow `parentId` children, so each layout pass stays flat.
 */
export function modelToFlow(
  model: ViewModel,
  layout: LayoutResult,
  options: ToFlowOptions = {},
): { nodes: Node[]; edges: Edge[] } {
  const childCount = new Map<string, number>();
  for (const n of model.nodes)
    if (n.parent) childCount.set(n.parent, (childCount.get(n.parent) ?? 0) + 1);

  // Lane layouts decide the flow axis, which also sets the card handle sides.
  const direction = layout.laneDirection ?? options.direction;
  const nodes: Node[] = (layout.lanes ?? []).map((box, index) =>
    laneNode(box, index, layout.laneDirection ?? "RIGHT"),
  );
  const shown = new Set<string>();
  const cardIds = new Set(
    model.nodes
      .filter((n) => layout.positions.has(n.id) && !isFrameNode(n, childCount))
      .map((n) => n.id),
  );
  const lane = layout.lanes
    ? laneHandles(
        model.edges.filter((e) => cardIds.has(e.source) && cardIds.has(e.target)),
        layout.positions,
        layout.lanes,
        layout.laneDirection ?? "RIGHT",
      )
    : undefined;
  for (const n of model.nodes) {
    const rect = layout.positions.get(n.id);
    if (!rect) continue;
    shown.add(n.id);
    const color = n.tags?.map((t) => options.colorOf?.(t)).find(Boolean);
    const isFrame = isFrameNode(n, childCount);
    const base = {
      id: n.id,
      position: { x: rect.x, y: rect.y },
      width: rect.width,
      height: rect.height,
      // React Flow only fills MiniMap rects for nodes that carry a size hint.
      initialWidth: rect.width,
      initialHeight: rect.height,
    };
    if (isFrame) {
      nodes.push({
        ...base,
        type: "frame",
        zIndex: -1,
        selectable: false,
        // Only cards are Tab stops; the frame's collapse toggle is a real button and stays reachable.
        focusable: false,
        data: {
          node: n,
          childCount: childCount.get(n.id) ?? 0,
          collapsed: Boolean(n.collapsed),
          color,
          onToggle: options.onToggleGroup,
        } satisfies FrameData,
      });
    } else {
      nodes.push({
        ...base,
        type: n.kind === "more" ? "more" : "card",
        ariaRole: "button",
        ariaLabel: cardLabel(n),
        data: {
          node: n,
          color,
          vertical: direction !== "RIGHT",
          ...(lane && { handles: lane.handles(n.id) }),
        } satisfies CardData,
      });
    }
  }

  // Frames have no handles, so in lane layouts (explicit handle ids) an edge to one cannot be drawn.
  const drawable = (id: string) => shown.has(id) && (!lane || cardIds.has(id));
  const edges: Edge[] = model.edges
    .filter((e) => drawable(e.source) && drawable(e.target))
    .map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      ...lane?.byEdge.get(e.id),
      label: resolveEdgeLabel(e, options.edgeLabels),
      labelBgPadding: [6, 3],
      labelBgBorderRadius: 4,
      data: { edge: e, label: e.label },
      className: edgeClassName(e),
      style: {
        stroke: toneVar(e.tone),
        strokeWidth: e.weight ? 1 + Math.min(3, Math.log2(1 + e.weight) / 2) : 1.5,
      },
      markerEnd:
        e.direction === "none" ? undefined : { type: markerType(e), color: toneVar(e.tone) },
      markerStart:
        e.direction === "both" ? { type: markerType(e), color: toneVar(e.tone) } : undefined,
    }));

  return { nodes, edges };
}
