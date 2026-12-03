import type { Rect, ViewModel, VLane, VNode } from "../model/types";
import type { LaneBox, LayoutResult } from "./types";

/** Id of the implicit lane that collects nodes with no lane. */
export const NO_LANE_ID = "__none__";

export interface LaneLayoutOptions {
  /** Lane id of a node; default `n.lane`. Return undefined for "no lane". */
  laneOf?: (n: VNode) => string | undefined;
  /** Order of steps inside a lane; default keeps the model's node order. */
  compare?: (a: VNode, b: VNode) => number;
  /**
   * Flow axis. RIGHT: lanes are columns left to right, steps stack top to bottom.
   * DOWN: lanes are rows top to bottom, steps run left to right.
   * Default `model.layout?.direction ?? "RIGHT"`.
   */
  direction?: "DOWN" | "RIGHT";
  nodeWidth?: number;
  nodeHeight?: number;
  /** Space between neighboring lanes. */
  laneGap?: number;
  /** Space between neighboring steps inside a lane. */
  stepGap?: number;
  /** Header thickness: its height for RIGHT lanes (default 64), its width for DOWN lanes (default 160). */
  headerSize?: number;
  /** Space between a lane's edge (and header) and its steps. */
  padding?: number;
}

const DEFAULTS = { nodeWidth: 240, nodeHeight: 132, laneGap: 24, stepGap: 40, padding: 16 };

/**
 * Pipeline layout: each node sits in a labeled lane. The lane fixes a node's
 * position along the flow axis, and its order inside the lane fixes the position
 * across it (see `LaneLayoutOptions.direction`). Synchronous, like `bandLayout`.
 *
 * - Lays out top-level nodes only (no `parent`) and ignores `kind: "group"` nodes, so groups and
 *   their frames do not appear. Edges play no part in placement. Handles follow the lane
 *   direction, so an edge between two steps of the same lane loops sideways (a known limit).
 * - Declared lanes (`model.lanes`) keep their order and stay visible when empty.
 * - A lane id used by a node but not declared is appended in first-seen order,
 *   with its id as the title.
 * - Nodes with no lane go into a final implicit lane (`NO_LANE_ID`, titled "Unassigned").
 * - Every lane rect has the same length (the longest lane) and spans header plus steps.
 *
 * The result carries the lane rectangles in `lanes` and the flow axis in `laneDirection`.
 */
export function laneLayout(model: ViewModel, options: LaneLayoutOptions = {}): LayoutResult {
  const direction = options.direction ?? model.layout?.direction ?? "RIGHT";
  const right = direction === "RIGHT";
  // An explicit `undefined` must not override a default.
  const o = {
    ...DEFAULTS,
    ...(Object.fromEntries(
      Object.entries(options).filter(([, v]) => v !== undefined),
    ) as LaneLayoutOptions),
  };
  const header = o.headerSize ?? (right ? 64 : 160);
  const laneOf = o.laneOf ?? ((n: VNode) => n.lane);

  const lanes: VLane[] = [];
  const members = new Map<string, VNode[]>();
  const add = (lane: VLane) => {
    lanes.push(lane);
    members.set(lane.id, []);
  };
  for (const l of model.lanes ?? []) if (!members.has(l.id)) add(l);

  const loose: VNode[] = [];
  for (const n of model.nodes) {
    if (n.parent || n.kind === "group") continue;
    const id = laneOf(n);
    if (id === undefined || id === "") loose.push(n);
    else {
      if (!members.has(id)) add({ id, title: id });
      members.get(id)!.push(n);
    }
  }
  if (loose.length) {
    add({ id: NO_LANE_ID, title: "Unassigned" });
    members.set(NO_LANE_ID, loose);
  }

  const steps = Math.max(0, ...[...members.values()].map((m) => m.length));
  // Cross-axis thickness of one lane and length of the longest lane (along the steps).
  const thickness = (right ? o.nodeWidth : o.nodeHeight) + 2 * o.padding;
  const stepSize = right ? o.nodeHeight : o.nodeWidth;
  const length = header + 2 * o.padding + steps * stepSize + Math.max(0, steps - 1) * o.stepGap;

  const positions = new Map<string, Rect>();
  const boxes: LaneBox[] = lanes.map((lane, i) => {
    const offset = i * (thickness + o.laneGap);
    const rect: Rect = right
      ? { x: offset, y: 0, width: thickness, height: length }
      : { x: 0, y: offset, width: length, height: thickness };
    const nodes = members.get(lane.id)!;
    const ordered = o.compare ? nodes.slice().sort(o.compare) : nodes;
    ordered.forEach((n, k) => {
      const along = header + o.padding + k * (stepSize + o.stepGap);
      positions.set(
        n.id,
        right
          ? { x: rect.x + o.padding, y: along, width: o.nodeWidth, height: o.nodeHeight }
          : { x: along, y: rect.y + o.padding, width: o.nodeWidth, height: o.nodeHeight },
      );
    });
    return { lane, rect, count: nodes.length, headerSize: header };
  });

  const span = lanes.length ? lanes.length * thickness + (lanes.length - 1) * o.laneGap : 0;
  return {
    positions,
    lanes: boxes,
    laneDirection: direction,
    width: right ? span : length,
    height: right ? length : span,
  };
}
