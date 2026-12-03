import type { Rect, ViewModel, VNode } from "../model/types";
import type { LayoutResult } from "./types";

export interface BandLayoutOptions {
  nodeWidth?: number;
  nodeHeight?: number;
  gapX?: number;
  gapY?: number;
  /** Extra vertical breathing room between DAG levels. */
  bandGap?: number;
  /** Floor for the cards-per-row cap (default 7: small graphs stay on one row). */
  minColumns?: number;
  /** Order within a band; default keeps the model's node order. */
  compare?: (a: VNode, b: VNode) => number;
}

const DEFAULTS = {
  nodeWidth: 240,
  nodeHeight: 132,
  gapX: 46,
  gapY: 84,
  bandGap: 40,
  minColumns: 7,
};

/** Comparator: larger numeric metric first (ties keep model order). */
export const byMetricDesc =
  (key: string) =>
  (a: VNode, b: VNode): number => {
    const v = (n: VNode) => {
      const x = n.metrics?.find((m) => m.key === key)?.value;
      return typeof x === "number" ? x : 0;
    };
    return v(b) - v(a);
  };

/**
 * Longest-path layered DAG layout (cycles broken via the DFS stack). Each DAG
 * level is a horizontal band; a band with more cards than the column cap wraps
 * into a centered grid block instead of running off-screen as one infinite row.
 * Bands stack top-down with a y-cursor so wrapped blocks never overlap.
 *
 * Lays out the model's top-level nodes (no `parent`); edges touching anything
 * else, and self-edges, are ignored.
 */
export function bandLayout(model: ViewModel, options: BandLayoutOptions = {}): LayoutResult {
  const o = { ...DEFAULTS, ...options };
  const nodes = model.nodes.filter((n) => !n.parent);
  const ids = new Set(nodes.map((n) => n.id));
  const pred = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  for (const e of model.edges)
    if (ids.has(e.source) && ids.has(e.target) && e.source !== e.target)
      pred.get(e.target)!.push(e.source);

  const layer = new Map<string, number>();
  const state = new Map<string, number>(); // 1 = on stack, 2 = done
  const dfs = (id: string) => {
    state.set(id, 1);
    let level = 0;
    for (const p of pred.get(id)!) {
      if (state.get(p) === 1) continue; // back-edge: ignore (break the cycle)
      if (state.get(p) !== 2) dfs(p);
      level = Math.max(level, (layer.get(p) || 0) + 1);
    }
    layer.set(id, level);
    state.set(id, 2);
  };
  for (const n of nodes) if (state.get(n.id) !== 2) dfs(n.id);

  const rows: Record<number, VNode[]> = {};
  for (const n of nodes) {
    const lvl = layer.get(n.id) || 0;
    if (!rows[lvl]) rows[lvl] = [];
    rows[lvl].push(n);
  }
  const lvls = Object.keys(rows)
    .map(Number)
    .sort((a, b) => a - b);

  // Cards-per-row cap: roughly square overall so a fat band wraps into a tidy
  // grid rather than a long line; scales up with the square root of the total.
  const widest = Math.max(1, ...lvls.map((l) => rows[l].length));
  const colCap = Math.min(widest, Math.max(o.minColumns, Math.ceil(Math.sqrt(nodes.length))));

  // Per band: balanced sub-rows (8 cards over cap 7 gives 4+4, not 7+1).
  const bands = lvls.map((l) => {
    const n = rows[l].length;
    const subRows = Math.ceil(n / colCap);
    return { l, subRows, perRow: Math.ceil(n / subRows) };
  });
  const maxPerRow = Math.max(1, ...bands.map((b) => b.perRow));
  const totalW = maxPerRow * o.nodeWidth + (maxPerRow - 1) * o.gapX;

  const positions = new Map<string, Rect>();
  let y = 0;
  for (const { l, subRows, perRow } of bands) {
    const row = o.compare ? rows[l].slice().sort(o.compare) : rows[l];
    for (let i = 0; i < row.length; i++) {
      const r = Math.floor(i / perRow);
      const cols = Math.min(perRow, row.length - r * perRow); // last sub-row may be short
      const rowW = cols * o.nodeWidth + (cols - 1) * o.gapX;
      const ox = (totalW - rowW) / 2; // center each sub-row
      const c = i - r * perRow;
      positions.set(row[i].id, {
        x: ox + c * (o.nodeWidth + o.gapX),
        y: y + r * (o.nodeHeight + o.gapY),
        width: o.nodeWidth,
        height: o.nodeHeight,
      });
    }
    y += subRows * (o.nodeHeight + o.gapY) + o.bandGap;
  }
  return { positions, width: totalW, height: y };
}
