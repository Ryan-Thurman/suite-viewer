import type { Rect, VLane } from "../model/types";

/** One lane of a lane layout: its definition, the rectangle it occupies and its step count. */
export interface LaneBox {
  lane: VLane;
  /** Header plus steps; every lane rect in one layout has the same length. */
  rect: Rect;
  /** Number of cards placed in the lane; sub-group frames are not counted. */
  count: number;
  /** Header thickness: its height for RIGHT lanes, its width for DOWN lanes. */
  headerSize: number;
}

/** Result of any layout adapter. Positions are absolute canvas coordinates. */
export interface LayoutResult {
  positions: Map<string, Rect>;
  width: number;
  height: number;
  /** Node ids left out because an ancestor group is collapsed. */
  hidden?: Set<string>;
  /** Lane layouts only: lanes in display order. `modelToFlow` renders them as background nodes. */
  lanes?: LaneBox[];
  /** Lane layouts only: the flow axis, RIGHT (lanes are columns) or DOWN (lanes are rows). */
  laneDirection?: "DOWN" | "RIGHT";
}
