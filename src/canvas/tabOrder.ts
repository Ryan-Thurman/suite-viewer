import type { Node } from "@xyflow/react";
import type { VNode } from "../model/types";
import type { CardData } from "./toFlow";

/** Options for {@link sortForTabOrder}. */
export interface TabOrderOptions {
  /** Layout direction: "DOWN" reads row by row, "RIGHT" column by column. Default "DOWN". */
  direction?: "DOWN" | "RIGHT";
  /**
   * Nodes whose primary-axis coordinates are within this many flow pixels of the first node of a
   * row (or column) count as aligned and are ordered along the other axis. Default 16.
   */
  tolerance?: number;
  /**
   * Replaces the default reading order. Receives the view-model nodes of two focusable nodes.
   * Keep the function stable (module-level or `useCallback`) so callers can memoize the result.
   */
  tabOrder?: (a: VNode, b: VNode) => number;
}

/** Whether React Flow should make this node a Tab stop (frames and background nodes opt out). */
export const isFocusableNode = (n: Node): boolean => n.focusable !== false;

/**
 * Orders React Flow nodes for keyboard navigation. Tab order is DOM order and React Flow renders
 * nodes in array order, so the canvas passes the result of this function as `nodes`. Focusable
 * nodes are sorted into reading order (row-major for "DOWN", column-major for "RIGHT", with a
 * tolerance for nearly aligned nodes) or by `tabOrder`; non-focusable nodes (frames) keep their
 * relative order and go first. Stacking is unaffected because it comes from each node's `zIndex`,
 * not from DOM order. Pure: the input array is not modified.
 */
export function sortForTabOrder(nodes: Node[], options: TabOrderOptions = {}): Node[] {
  const { direction = "DOWN", tolerance = 16, tabOrder } = options;
  const rest = nodes.filter((n) => !isFocusableNode(n));
  const focusable = nodes.filter(isFocusableNode);
  const vnodeOf = (n: Node) => (n.data as Partial<CardData>).node;

  if (tabOrder) {
    const sorted = [...focusable].sort((a, b) => {
      const va = vnodeOf(a);
      const vb = vnodeOf(b);
      return va && vb ? tabOrder(va, vb) : 0;
    });
    return [...rest, ...sorted];
  }

  const major = (n: Node) => (direction === "RIGHT" ? n.position.x : n.position.y);
  const minor = (n: Node) => (direction === "RIGHT" ? n.position.y : n.position.x);
  const byMajor = [...focusable].sort((a, b) => major(a) - major(b) || minor(a) - minor(b));
  const out: Node[] = [];
  let line: Node[] = [];
  const flush = () => {
    out.push(...line.sort((a, b) => minor(a) - minor(b)));
    line = [];
  };
  for (const n of byMajor) {
    if (line.length && major(n) - major(line[0]) > tolerance) flush();
    line.push(n);
  }
  flush();
  return [...rest, ...out];
}
