// ELK (`elkjs`) layered layout for the view model.
//
// We deliberately do NOT use ELK's hierarchical mode: elkjs throws on a compound
// node that is also an edge endpoint (an expanded group linked to another group).
// Instead the model layout runs ELK in flat passes: once per expanded group's
// children (innermost first), then once over the top level with groups as
// fixed-size atoms, and composes absolute positions itself.
import ELK, { type ELK as ElkEngine } from "elkjs/lib/elk-api.js";
import type { Rect, ViewModel, VNode } from "../model/types";
import { collectLanes } from "./lane";
import type { LaneBox, LayoutResult } from "./types";

/** Builds the ELK Web Worker. Bundlers resolve worker URLs differently, so the consumer supplies it. */
export type ElkWorkerFactory = () => Worker;

export interface FlatNode {
  id: string;
  width: number;
  height: number;
  /**
   * Partition index. When any node has one, the pass runs with ELK partitioning: nodes of a
   * lower partition are placed in earlier layers than nodes of a higher one.
   */
  partition?: number;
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

export interface ElkLaneOptions
  extends Pick<
    ElkLayoutOptions,
    "direction" | "layerSpacing" | "nodeSpacing" | "edgeNodeSpacing" | "defaultSize"
  > {
  /** Lane id of a node; default `n.lane`. Return undefined for "no lane". */
  laneOf?: (n: VNode) => string | undefined;
  /** Space between neighboring lanes (default 24). */
  laneGap?: number;
  /** Header thickness: its height for RIGHT lanes (default 64), its width for DOWN lanes (default 160). */
  headerSize?: number;
  /** Space between a lane's edge (and header) and its steps (default 16). */
  padding?: number;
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
  /**
   * Lane layout driven by ELK partitioning: each lane is a partition, so lanes keep their order
   * while edges order the steps inside them. Same lanes, lane order and result shape as
   * `laneLayout` (`compare` is not supported: edges order the steps), but only top-level nodes are laid out: groups and nested nodes are left out
   * (use `laneLayout` for sub-groups). Steps in a lane follow ELK layers, so lane thickness
   * follows the content (chained steps make a lane grow across the flow axis); all lanes share one length.
   */
  layoutLanes(model: ViewModel, options?: ElkLaneOptions): Promise<LayoutResult>;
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
    const partitioned = nodes.some((n) => n.partition !== undefined);
    const graph = {
      id: "root",
      layoutOptions: {
        ...elkOptions(o),
        // ELK ignores partitions when it splits the graph into components.
        ...(partitioned && {
          "elk.partitioning.activate": "true",
          "elk.separateConnectedComponents": "false",
        }),
      },
      children: nodes.map((n) => ({
        id: n.id,
        width: n.width,
        height: n.height,
        ...(n.partition !== undefined && {
          layoutOptions: { "elk.partitioning.partition": String(n.partition) },
        }),
      })),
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

  const layoutLanes: ElkAdapter["layoutLanes"] = async (model, options = {}) => {
    const direction = options.direction ?? model.layout?.direction ?? "RIGHT";
    const right = direction === "RIGHT";
    const pad = options.padding ?? 16;
    const gap = options.laneGap ?? 24;
    const header = options.headerSize ?? (right ? 64 : 160);
    const size = options.defaultSize ?? DEFAULTS.defaultSize;
    const { lanes, members } = collectLanes(model, options.laneOf ?? ((n) => n.lane));
    // Groups (sub-groups in `laneLayout`) and their children are not laid out here.
    for (const [id, list] of members)
      members.set(
        id,
        list.filter((n) => n.kind !== "group"),
      );

    const partitionOf = new Map<string, number>();
    lanes.forEach((l, i) => {
      for (const n of members.get(l.id)!) partitionOf.set(n.id, i);
    });
    const seen = new Set<string>();
    const edges: FlatEdge[] = [];
    for (const e of model.edges) {
      const key = `${e.source}\u0000${e.target}`;
      if (!partitionOf.has(e.source) || !partitionOf.has(e.target) || e.source === e.target)
        continue;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({ id: e.id, source: e.source, target: e.target });
    }
    const nodes = lanes.flatMap((l, i) =>
      members.get(l.id)!.map((n) => {
        const s = n.size ?? size;
        return { id: n.id, width: s.width, height: s.height, partition: i };
      }),
    );
    const res = await flat(nodes, edges, {
      direction,
      layerSpacing: options.layerSpacing,
      nodeSpacing: options.nodeSpacing,
      edgeNodeSpacing: options.edgeNodeSpacing,
      padding: 0,
    });

    // Axis names: `lane` runs across the lanes (x for RIGHT), `step` along them.
    const [lp, lw, sp, sw] = right
      ? (["x", "width", "y", "height"] as const)
      : (["y", "height", "x", "width"] as const);
    let minStep = Number.POSITIVE_INFINITY;
    for (const p of res.positions.values()) minStep = Math.min(minStep, p[sp]);
    const stepShift = header + pad - (Number.isFinite(minStep) ? minStep : 0);

    // Re-pack lanes along the lane axis so every gap is `laneGap`; empty lanes keep a default width.
    const emptyWidth = (right ? size.width : size.height) + 2 * pad;
    const placed = new Map<string, Rect>();
    const bounds: { start: number; len: number }[] = [];
    let cursor = 0;
    let bottom = header + 2 * pad;
    for (const lane of lanes) {
      const rects = members.get(lane.id)!.map((n) => res.positions.get(n.id)!);
      const lo = Math.min(...rects.map((r) => r[lp]));
      const hi = Math.max(...rects.map((r) => r[lp] + r[lw]));
      const shift = rects.length ? cursor + pad - lo : 0;
      const len = rects.length ? hi - lo + 2 * pad : emptyWidth;
      for (const n of members.get(lane.id)!) {
        const r = res.positions.get(n.id)!;
        placed.set(n.id, { ...r, [lp]: r[lp] + shift, [sp]: r[sp] + stepShift });
        bottom = Math.max(bottom, r[sp] + stepShift + r[sw] + pad);
      }
      bounds.push({ start: cursor, len });
      cursor += len + gap;
    }
    const boxes: LaneBox[] = lanes.map((lane, i) => ({
      lane,
      rect: (right
        ? { x: bounds[i].start, y: 0, width: bounds[i].len, height: bottom }
        : { x: 0, y: bounds[i].start, width: bottom, height: bounds[i].len }) as Rect,
      count: members.get(lane.id)!.length,
      headerSize: header,
    }));
    const span = lanes.length ? cursor - gap : 0;
    return {
      positions: placed,
      lanes: boxes,
      laneDirection: direction,
      width: right ? span : bottom,
      height: right ? bottom : span,
    };
  };

  return {
    flat,
    layoutModel,
    layoutLanes,
    terminate() {
      void engine?.then((e) => {
        // The bundled single-thread engine wraps a stub worker without `terminate`; skip only that case.
        const promised = (e as unknown as { worker?: { worker?: { terminate?: unknown } } }).worker;
        if (typeof promised?.worker?.terminate === "function") e.terminateWorker();
      });
      engine = undefined;
    },
  };
}
