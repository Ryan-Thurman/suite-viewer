import type { Rect } from "../model/types";

/** Result of any layout adapter. Positions are absolute canvas coordinates. */
export interface LayoutResult {
  positions: Map<string, Rect>;
  width: number;
  height: number;
  /** Node ids left out because an ancestor group is collapsed. */
  hidden?: Set<string>;
}
