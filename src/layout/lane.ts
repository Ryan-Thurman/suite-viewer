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
  /** Sub-groups: height of the title strip above a sub-group's children (default 36). */
  groupHeader?: number;
  /** Sub-groups: space between a sub-group's frame and its children (default 12). */
  groupPadding?: number;
}

const DEFAULTS = {
  nodeWidth: 240,
  nodeHeight: 132,
  laneGap: 24,
  stepGap: 40,
  padding: 16,
  groupHeader: 36,
  groupPadding: 12,
};

/** Lanes in display order and the top-level nodes (and sub-group nodes) of each. */
export function collectLanes(
  model: ViewModel,
  laneOf: (n: VNode) => string | undefined,
): { lanes: VLane[]; members: Map<string, VNode[]> } {
  const lanes: VLane[] = [];
  const members = new Map<string, VNode[]>();
  const add = (lane: VLane) => {
    lanes.push(lane);
    members.set(lane.id, []);
  };
  for (const l of model.lanes ?? []) if (!members.has(l.id)) add(l);

  const loose: VNode[] = [];
  for (const n of model.nodes) {
    if (n.parent) continue;
    const id = laneOf(n);
    // A group without a lane stays ignored; only a group with a lane is a sub-group.
    if (id === undefined || id === "") {
      if (n.kind !== "group") loose.push(n);
    } else {
      if (!members.has(id)) add({ id, title: id });
      members.get(id)!.push(n);
    }
  }
  if (loose.length) {
    add({ id: NO_LANE_ID, title: "Unassigned" });
    members.set(NO_LANE_ID, loose);
  }
  return { lanes, members };
}

/**
 * Pipeline layout: each node sits in a labeled lane. The lane fixes a node's
 * position along the flow axis, and its order inside the lane fixes the position
 * across it (see `LaneLayoutOptions.direction`). Synchronous, like `bandLayout`.
 *
 * - Edges play no part in placement (see `ElkAdapter.layoutLanes` for an edge-aware variant).
 *   `GraphCanvas` picks handle sides per edge: cross-lane edges use the flow axis, edges inside
 *   one lane connect along the lane axis, so they
 *   do not loop sideways. They avoid the nodes between adjacent steps only: an edge that skips a step
 *   (A to C with B between) still runs behind B. Edges to a sub-group frame are not drawn.
 * - A top-level node is a step. A `kind: "group"` node with a lane is a labeled sub-group: it
 *   takes its place in the lane's step order, and its children (nodes whose `parent` is the group
 *   id; one level, direct children only) are stacked inside it under a title strip, in model order
 *   or by `compare`. A collapsed (or empty) sub-group shrinks to its title strip and its children
 *   are returned in `hidden`. The children's own `lane` is ignored: they sit in the group's lane.
 *   Groups without a lane, deeper nesting and children of other nodes are left out.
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
  const { lanes, members } = collectLanes(model, laneOf);

  const kids = new Map<string, VNode[]>();
  for (const n of model.nodes)
    if (n.parent && n.kind !== "group") kids.set(n.parent, [...(kids.get(n.parent) ?? []), n]);
  const sort = (list: VNode[]) => (o.compare ? list.slice().sort(o.compare) : list);

  const isSub = (n: VNode) => n.kind === "group";
  const hasSub = [...members.values()].some((m) => m.some(isSub));
  const gp = o.groupPadding;
  const sh = o.groupHeader;
  // Cross-axis room around the cards inside a lane, so sub-group frames fit around them.
  const lead = hasSub ? (right ? gp : sh + gp) : 0;
  const tail = hasSub ? gp : 0;
  const cardCross = right ? o.nodeWidth : o.nodeHeight;
  const thickness = cardCross + lead + tail + 2 * o.padding;
  const stepSize = right ? o.nodeHeight : o.nodeWidth;
  const run = (k: number) => k * stepSize + Math.max(0, k - 1) * o.stepGap;
  // Length of a step or sub-group along the lane.
  const visible = new Map<string, VNode[]>();
  const shown = (n: VNode) => {
    if (!isSub(n) || n.collapsed) return [];
    if (!visible.has(n.id)) visible.set(n.id, sort(kids.get(n.id) ?? []));
    return visible.get(n.id)!;
  };
  const sizeOf = (n: VNode) => {
    if (!isSub(n)) return stepSize;
    const k = shown(n).length;
    if (n.collapsed || k === 0) return right ? sh : o.nodeWidth;
    return right ? sh + gp + run(k) + gp : gp + run(k) + gp;
  };

  const lengthOf = (items: VNode[]) =>
    items.reduce((sum, n, i) => sum + sizeOf(n) + (i ? o.stepGap : 0), 0);
  const body = Math.max(0, ...[...members.values()].map((m) => lengthOf(m)));
  const length = header + 2 * o.padding + body;

  const positions = new Map<string, Rect>();
  const hidden = new Set<string>();
  const boxes: LaneBox[] = lanes.map((lane, i) => {
    const offset = i * (thickness + o.laneGap);
    const rect: Rect = right
      ? { x: offset, y: 0, width: thickness, height: length }
      : { x: 0, y: offset, width: length, height: thickness };
    const cross = (right ? rect.x : rect.y) + o.padding; // start of the lane's content band
    const cardAt = (a: number, across: number): Rect => ({
      ...(right ? { x: across, y: a } : { x: a, y: across }),
      width: o.nodeWidth,
      height: o.nodeHeight,
    });
    let count = 0;
    let along = header + o.padding;
    for (const n of sort(members.get(lane.id)!)) {
      const list = shown(n);
      if (!isSub(n)) {
        positions.set(n.id, cardAt(along, cross + lead));
        count++;
      } else {
        const len = sizeOf(n);
        const open = list.length > 0;
        // Frame cross extent: the whole content band, or just the title strip when collapsed (DOWN).
        const crossLen = right ? thickness - 2 * o.padding : open ? lead + cardCross + tail : sh;
        positions.set(
          n.id,
          right
            ? { x: cross, y: along, width: crossLen, height: len }
            : { x: along, y: cross, width: len, height: crossLen },
        );
        list.forEach((c, j) => {
          const a = along + (right ? sh + gp : gp) + j * (stepSize + o.stepGap);
          positions.set(c.id, cardAt(a, cross + lead));
          count++;
        });
        if (!open) for (const c of kids.get(n.id) ?? []) hidden.add(c.id);
      }
      along += sizeOf(n) + o.stepGap;
    }
    return { lane, rect, count, headerSize: header };
  });

  const span = lanes.length ? lanes.length * thickness + (lanes.length - 1) * o.laneGap : 0;
  return {
    positions,
    hidden,
    lanes: boxes,
    laneDirection: direction,
    width: right ? span : length,
    height: right ? length : span,
  };
}
