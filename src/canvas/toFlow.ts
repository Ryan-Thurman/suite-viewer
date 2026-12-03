import { type Edge, MarkerType, type Node } from "@xyflow/react";
import type { LaneBox, LayoutResult } from "../layout/types";
import type { Tone, ViewModel, VLane, VNode } from "../model/types";

export interface CardData extends Record<string, unknown> {
  node: VNode;
  color?: string;
  vertical: boolean;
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
  for (const n of model.nodes) {
    const rect = layout.positions.get(n.id);
    if (!rect) continue;
    shown.add(n.id);
    const color = n.tags?.map((t) => options.colorOf?.(t)).find(Boolean);
    const isFrame = n.kind === "group" || (childCount.get(n.id) ?? 0) > 0;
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
        type: "card",
        data: { node: n, color, vertical: direction !== "RIGHT" } satisfies CardData,
      });
    }
  }

  const edges: Edge[] = model.edges
    .filter((e) => shown.has(e.source) && shown.has(e.target))
    .map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: options.edgeLabels === "all" ? e.label : undefined,
      data: { edge: e, label: e.label },
      className: e.style && e.style !== "solid" ? `vw-edge-${e.style}` : undefined,
      style: {
        stroke: toneVar(e.tone),
        strokeWidth: e.weight ? 1 + Math.min(3, Math.log2(1 + e.weight) / 2) : 1.5,
        strokeDasharray: e.style === "dashed" ? "6 4" : e.style === "dotted" ? "2 4" : undefined,
      },
      markerEnd:
        e.direction === "none"
          ? undefined
          : { type: MarkerType.ArrowClosed, color: toneVar(e.tone) },
      markerStart:
        e.direction === "both"
          ? { type: MarkerType.ArrowClosed, color: toneVar(e.tone) }
          : undefined,
    }));

  return { nodes, edges };
}
