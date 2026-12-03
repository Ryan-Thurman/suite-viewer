// ELK (`elkjs`) layered layout for the view model.
//
// We deliberately do NOT use ELK's hierarchical mode: elkjs throws on a compound
// node that is also an edge endpoint (an expanded group linked to another group).
// Instead the model layout runs ELK in flat passes: once per expanded group's
// children (innermost first), then once over the top level with groups as
// fixed-size atoms, and composes absolute positions itself.
import ELK, { type ELK as ElkEngine } from "elkjs/lib/elk-api.js";
import type { Rect, ViewModel, VNode } from "../model/types";
import type { LayoutResult } from "./types";

/** Builds the ELK Web Worker. Bundlers resolve worker URLs differently, so the consumer supplies it. */
export type ElkWorkerFactory = () => Worker;

export interface FlatNode {
  id: string;
  width: number;
  height: number;
}
export interface FlatEdge {
  id: string;
  source: string;
  target: string;
}
export interface FlatLayout {
  positions: Map<string, Rect & { id: string }>;
  width: number;
  height: number;
}

export interface ElkLayoutOptions {
  direction?: "DOWN" | "RIGHT";
  layerSpacing?: number;
  nodeSpacing?: number;
  edgeNodeSpacing?: number;
  padding?: number;
  aspectRatio?: number;
  /** Size for nodes without `size`. */
  defaultSize?: { width: number; height: number };
  /** Room above a group's children for its title bar. */
  groupHeader?: number;
  /** Padding inside an expanded group. */
  groupPadding?: number;
}

const DEFAULTS: Required<ElkLayoutOptions> = {
  direction: "DOWN",
  layerSpacing: 70,
  nodeSpacing: 48,
  edgeNodeSpacing: 30,
  padding: 20,
  aspectRatio: 1.7,
  defaultSize: { width: 240, height: 132 },
  groupHeader: 36,
  groupPadding: 16,
};

function elkOptions(o: Required<ElkLayoutOptions>) {
  const p = o.padding;
  return {
    "elk.algorithm": "layered",
    "elk.direction": o.direction,
    "elk.layered.spacing.nodeNodeBetweenLayers": String(o.layerSpacing),
    "elk.spacing.nodeNode": String(o.nodeSpacing),
    "elk.layered.spacing.edgeNodeBetweenLayers": String(o.edgeNodeSpacing),
    "elk.padding": `[top=${p},left=${p},bottom=${p},right=${p}]`,
    // Pack disconnected nodes into a squarer canvas instead of one very wide line,
    // so fit-view does not zoom everything down to specks.
    "elk.separateConnectedComponents": "true",
    "elk.aspectRatio": String(o.aspectRatio),
  };
}

export interface ElkAdapter {
  /** One flat ELK pass over peers (no nesting): absolute positions within the pass plus its bounding box. */
  flat(nodes: FlatNode[], edges: FlatEdge[], options?: ElkLayoutOptions): Promise<FlatLayout>;
  /** Layered layout of a whole view model, with group frames sized around their children. */
  layoutModel(model: ViewModel, options?: ElkLayoutOptions): Promise<LayoutResult>;
  terminate(): void;
}

/**
 * Creates an ELK adapter. With a `workerFactory` layout runs off the main thread;
 * without one the bundled single-thread engine is loaded lazily (fine for tests,
 * small graphs and Node).
 */
export function createElkAdapter(opts: { workerFactory?: ElkWorkerFactory } = {}): ElkAdapter {
  let engine: Promise<ElkEngine> | undefined;
  const getEngine = () => {
    engine ??= opts.workerFactory
      ? Promise.resolve(new ELK({ workerFactory: opts.workerFactory }))
      : import("elkjs/lib/elk.bundled.js").then((m) => new m.default());
    return engine;
  };

  const flat: ElkAdapter["flat"] = async (nodes, edges, options = {}) => {
    const o = { ...DEFAULTS, ...options };
    const graph = {
      id: "root",
      layoutOptions: elkOptions(o),
      children: nodes.map((n) => ({ id: n.id, width: n.width, height: n.height })),
      edges: edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
    };
    const res = await (await getEngine()).layout(graph);
    const positions = new Map<string, Rect & { id: string }>();
    for (const n of res.children ?? []) {
      positions.set(n.id, {
        id: n.id,
        x: n.x ?? 0,
        y: n.y ?? 0,
        width: n.width ?? 0,
        height: n.height ?? 0,
      });
    }
    return { positions, width: res.width ?? 0, height: res.height ?? 0 };
  };

  const layoutModel: ElkAdapter["layoutModel"] = async (model, options = {}) => {
    const o = {
      ...DEFAULTS,
      direction: model.layout?.direction ?? DEFAULTS.direction,
      ...options,
    };
    const byId = new Map(model.nodes.map((n) => [n.id, n]));
    const children = new Map<string | undefined, VNode[]>();
    for (const n of model.nodes) {
      const key = n.parent && byId.has(n.parent) ? n.parent : undefined;
      children.set(key, [...(children.get(key) ?? []), n]);
    }
    const isExpandedGroup = (n: VNode) => (children.get(n.id)?.length ?? 0) > 0 && !n.collapsed;

    const positions = new Map<string, Rect>();
    const hidden = new Set<string>();
    const hide = (id: string) => {
      for (const c of children.get(id) ?? []) {
        hidden.add(c.id);
        hide(c.id);
      }
    };
    // Rect of each laid-out node relative to its own pass; shifted to absolute at the end.
    const local = new Map<string, Rect>();
    const sizeOf = new Map<string, { width: number; height: number }>();

    // Which direct child of `scope` contains `id` (or undefined when outside the scope).
    const ancestorIn = (id: string, scope: string | undefined): string | undefined => {
      let cur: VNode | undefined = byId.get(id);
      while (cur) {
        const p = cur.parent && byId.has(cur.parent) ? cur.parent : undefined;
        if (p === scope) return cur.id;
        cur = p ? byId.get(p) : undefined;
      }
      return undefined;
    };

    async function pass(scope: string | undefined): Promise<{ width: number; height: number }> {
      const members = children.get(scope) ?? [];
      for (const m of members) {
        if (m.collapsed) hide(m.id);
        else if (isExpandedGroup(m)) sizeOf.set(m.id, await pass(m.id));
      }
      const inScope = new Set(members.map((m) => m.id));
      const seen = new Set<string>();
      const edges: FlatEdge[] = [];
      for (const e of model.edges) {
        const s = ancestorIn(e.source, scope);
        const t = ancestorIn(e.target, scope);
        if (!s || !t || s === t || !inScope.has(s) || !inScope.has(t)) continue;
        const key = `${s}\u0000${t}`;
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push({ id: `${s}->${t}`, source: s, target: t });
      }
      const nodes = members.map((m) => {
        const size = isExpandedGroup(m) ? sizeOf.get(m.id)! : (m.size ?? o.defaultSize);
        return { id: m.id, width: size.width, height: size.height };
      });
      const sub = await flat(nodes, edges, scope ? { ...o, padding: o.groupPadding } : o);
      for (const m of members) {
        const p = sub.positions.get(m.id);
        if (p)
          local.set(m.id, {
            x: p.x,
            y: p.y + (scope ? o.groupHeader : 0),
            width: p.width,
            height: p.height,
          });
      }
      return { width: sub.width, height: sub.height + (scope ? o.groupHeader : 0) };
    }

    const total = await pass(undefined);

    // Compose absolute positions top-down.
    const place = (scope: string | undefined, ox: number, oy: number) => {
      for (const m of children.get(scope) ?? []) {
        const r = local.get(m.id);
        if (!r) continue;
        const abs = { x: r.x + ox, y: r.y + oy, width: r.width, height: r.height };
        positions.set(m.id, abs);
        if (isExpandedGroup(m)) place(m.id, abs.x, abs.y);
      }
    };
    place(undefined, 0, 0);
    return { positions, width: total.width, height: total.height, hidden };
  };

  return {
    flat,
    layoutModel,
    terminate() {
      void engine?.then((e) => e.terminateWorker());
      engine = undefined;
    },
  };
}
