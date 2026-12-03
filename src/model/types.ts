// The view model: plain, serializable data that every consumer converts its own
// domain data into. The library never imports a consumer's types. No colors live
// here; visual emphasis goes through `tone` and `tags`, resolved by CSS variables
// (see styles/theme.css) or a consumer-supplied `colorOf`.

export type Tone = "neutral" | "good" | "warn" | "bad" | "info" | "muted";

export type Side = "top" | "right" | "bottom" | "left";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VStatus {
  /** Drives the pill and halo color. */
  level: Tone;
  /** Short text, for example "Health B", "affected", "pass". */
  label?: string;
  /** Optional score, 0..10 or 0..1; the consumer decides the scale. */
  score?: number;
  /** Impact overlay marker. */
  effect?: "changed" | "affected" | "removed" | "added" | "tested";
}

export interface VMetric {
  key: string;
  label: string;
  value: number | string;
  unit?: string;
}

export interface VPort {
  id: string;
  side: Side;
  label?: string;
}

export interface VLink {
  kind: "drill" | "source" | "docs" | "view" | "external";
  href?: string;
  target?: string;
  label?: string;
}

export interface VNode {
  id: string;
  /**
   * Free-form kind ("layer", "file", "service", "group", ...); picks the node renderer.
   * The kind "more" is a "+N more" pseudo-node, see `moreOf`.
   */
  kind: string;
  title: string;
  /** Eyebrow line: repo, path, kind label. */
  subtitle?: string;
  summary?: string;
  /** Id of the enclosing group node (nesting). */
  parent?: string;
  /** Id of the lane this node sits in; read by `laneLayout` (see `ViewModel.lanes`). */
  lane?: string;
  /** Groups only: whether the group starts collapsed. */
  collapsed?: boolean;
  /** Legend and filter keys: layer, role, community, "test", ... */
  tags?: string[];
  tone?: Tone;
  status?: VStatus;
  metrics?: VMetric[];
  ports?: VPort[];
  /**
   * Kind "more" only: ids of the nodes this pseudo-node stands for. While it is unexpanded
   * `GraphCanvas` leaves those nodes (and their descendants) out of the layout and re-routes
   * their edges to this node; clicking it expands them. `title` is the label, default "+N more".
   */
  moreOf?: string[];
  /** Pre-laid-out placement; used by the "preset" layout. */
  position?: { x: number; y: number };
  size?: { width: number; height: number };
  links?: VLink[];
  /** Opaque payload handed back to callbacks; the library never reads it. */
  data?: Record<string, unknown>;
}

export interface VEdge {
  id: string;
  source: string;
  target: string;
  sourcePort?: string;
  targetPort?: string;
  /** Relationship kind: imports, calls, depends_on, ... */
  kind?: string;
  label?: string;
  /** Thickness or ordering hint. */
  weight?: number;
  tone?: Tone;
  style?: "solid" | "dashed" | "dotted";
  direction?: "forward" | "both" | "none";
  /** Arrowhead shape for the ends `direction` marks: filled (default) or open chevron. */
  arrow?: "closed" | "open";
  /**
   * Per-edge label override. "always" shows the label even when the canvas
   * `edgeLabels` is "hover"; "hover" (default) follows the canvas mode. The
   * canvas mode "none" hides every label regardless.
   */
  labelVisibility?: "always" | "hover";
  /** Renders the edge faded (class `vw-dim`, opacity `--vw-dim-opacity`), label included. */
  dimmed?: boolean;
  /** Pre-routed polyline. */
  points?: { x: number; y: number }[];
  status?: VStatus;
  data?: Record<string, unknown>;
}

export interface VGroup {
  id: string;
  title: string;
  tags?: string[];
  childCount?: number;
}

/** A labeled lane (pipeline stage) for `laneLayout`. Nodes join a lane with `VNode.lane`. */
export interface VLane {
  id: string;
  title: string;
  subtitle?: string;
  /** Longer description, shown as a tooltip on the lane header. */
  hint?: string;
}

export interface VLegendItem {
  key: string;
  label: string;
  tone?: Tone;
}

export interface ViewModel {
  version: 1;
  id: string;
  title?: string;
  /** Flat list; nesting is expressed with `parent`. */
  nodes: VNode[];
  edges: VEdge[];
  /** Optional metadata for frames; the frame itself is a VNode with kind "group". */
  groups?: VGroup[];
  legend?: VLegendItem[];
  /** Lanes in display order, for `laneLayout`. Declared lanes stay visible when empty. */
  lanes?: VLane[];
  /** Layout hints; positions live on nodes. */
  layout?: { direction?: "DOWN" | "RIGHT"; bounds?: Rect };
  meta?: Record<string, unknown>;
}
