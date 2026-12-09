import { toPng as h2iPng, toSvg as h2iSvg } from "html-to-image";
import type { Rect } from "../model/types";

/** What an export captures. */
export type ExportScope = "viewport" | "diagram";

/** Options shared by `toSvg` and `toPng`. */
export interface ExportOptions {
  /**
   * "viewport" (default) captures what is on screen now. "diagram" captures every node, fitted into an
   * image sized from the diagram bounds. It needs `bounds`; `GraphCanvasHandle` supplies them.
   */
  scope?: ExportScope;
  /** Padding around the diagram in image pixels (never scaled by the caps), "diagram" scope only. Default 16. */
  padding?: number;
  /** Device pixel ratio of the raster output. Default 2 for PNG; SVG ignores it. */
  pixelRatio?: number;
  /**
   * Any CSS color, or "transparent". Default: the resolved `--vw-canvas` color of the root, so light
   * and dark themes export with their own background.
   */
  background?: string | "transparent";
  /** Keeps the dotted background pattern. Default false. */
  includeBackground?: boolean;
  /** Cap on the "diagram" image width in pixels; the diagram is scaled down to fit. Default 4096. */
  maxWidth?: number;
  /** Cap on the "diagram" image height in pixels; the diagram is scaled down to fit. Default 4096. */
  maxHeight?: number;
  /** Diagram bounds in flow coordinates (see React Flow `getNodesBounds`). Required for "diagram" scope. */
  bounds?: Rect;
}

/** Image size and viewport transform that fit a diagram into an export image. */
export interface DiagramFrame {
  width: number;
  height: number;
  /** CSS transform for the `.react-flow__viewport` element. */
  transform: string;
}

const DEFAULT_PADDING = 16;
const DEFAULT_MAX = 4096;

/** Chrome that never belongs in an export. The background is handled separately. */
const CHROME_SELECTORS = [
  ".react-flow__minimap",
  ".react-flow__controls",
  ".react-flow__panel",
  ".react-flow__attribution",
];

/**
 * Pure: sizes the export image for `bounds` (padding kept in image pixels, capped by `maxWidth`/`maxHeight`) and
 * returns the viewport transform that maps the bounds into it. Throws if the bounds are empty.
 */
export function computeDiagramFrame(
  bounds: Rect,
  options: Pick<ExportOptions, "padding" | "maxWidth" | "maxHeight"> = {},
): DiagramFrame {
  const { padding = DEFAULT_PADDING, maxWidth = DEFAULT_MAX, maxHeight = DEFAULT_MAX } = options;
  if (!(bounds.width > 0 && bounds.height > 0)) {
    throw new Error("suite-viewer: cannot export a diagram without nodes");
  }
  const scale = Math.min(
    1,
    Math.max(1, maxWidth - 2 * padding) / bounds.width,
    Math.max(1, maxHeight - 2 * padding) / bounds.height,
  );
  const x = padding - bounds.x * scale;
  const y = padding - bounds.y * scale;
  return {
    width: Math.max(1, Math.round(bounds.width * scale + 2 * padding)),
    height: Math.max(1, Math.round(bounds.height * scale + 2 * padding)),
    transform: `translate(${x}px, ${y}px) scale(${scale})`,
  };
}

/** Pure: html-to-image filter that drops MiniMap, Controls, panels, attribution and (optionally) the dots. */
export function exportFilter(includeBackground = false): (node: HTMLElement) => boolean {
  const selectors = includeBackground
    ? CHROME_SELECTORS
    : [...CHROME_SELECTORS, ".react-flow__background"];
  return (node) => !(node instanceof Element && selectors.some((s) => node.matches(s)));
}

function resolveBackground(root: HTMLElement, background: string | undefined): string | undefined {
  if (background === "transparent") return undefined;
  if (background) return background;
  return getComputedStyle(root).getPropertyValue("--vw-canvas").trim() || undefined;
}

/** Builds the html-to-image options (and the element to capture) for a scope. Exported for tests. */
export function buildCaptureOptions(
  root: HTMLElement,
  options: ExportOptions = {},
  defaultPixelRatio = 1,
) {
  const { scope = "viewport", includeBackground = false, pixelRatio = defaultPixelRatio } = options;
  const common = {
    pixelRatio,
    backgroundColor: resolveBackground(root, options.background),
    filter: exportFilter(includeBackground),
  };
  if (scope === "viewport") return { element: root, options: common };
  if (!options.bounds) throw new Error('suite-viewer: scope "diagram" needs options.bounds');
  const element = root.querySelector<HTMLElement>(".react-flow__viewport");
  if (!element) throw new Error("suite-viewer: .react-flow__viewport not found under root");
  const frame = computeDiagramFrame(options.bounds, options);
  return {
    element,
    options: {
      ...common,
      width: frame.width,
      height: frame.height,
      style: {
        width: `${frame.width}px`,
        height: `${frame.height}px`,
        transform: frame.transform,
      },
    },
  };
}

/** Elements with pinned variables: overlapping exports share one pin, the last one out unpins. */
const pins = new Map<HTMLElement, { count: number; names: string[] }>();

/**
 * Inline styles such as an edge's `stroke: var(--vw-edge)` survive html-to-image unresolved, and the
 * exported image has no `.vw-root` rule to define the variable, so the edges would vanish. Pins the
 * resolved `--vw-*` values as inline custom properties on the captured element (which html-to-image
 * copies into the image) while `run` captures, then restores. Names come from iterating the computed
 * style, which lists inherited custom properties in Chromium and Firefox; a browser that does not
 * would export without the pin. Values an app already set inline on the element are left alone.
 */
async function withThemeVariables<T>(element: HTMLElement, run: () => Promise<T>): Promise<T> {
  let pin = pins.get(element);
  if (pin) pin.count++;
  else {
    const computed = getComputedStyle(element);
    const names = Array.from(computed).filter(
      (name) => name.startsWith("--vw-") && !element.style.getPropertyValue(name),
    );
    for (const name of names) element.style.setProperty(name, computed.getPropertyValue(name));
    pin = { count: 1, names };
    pins.set(element, pin);
  }
  try {
    return await run();
  } finally {
    if (--pin.count === 0) {
      for (const name of pin.names) element.style.removeProperty(name);
      pins.delete(element);
    }
  }
}

/**
 * Renders the canvas under `root` (the `.vw-root` element) to an SVG data URL
 * (`data:image/svg+xml;...`). Computed styles are inlined, so `--vw-*` colors are exported resolved.
 * For "diagram" scope every node must be in the DOM; `GraphCanvasHandle.toSvg` ensures that.
 */
export function toSvg(root: HTMLElement, options?: ExportOptions): Promise<string> {
  const { element, options: opts } = buildCaptureOptions(root, options);
  return withThemeVariables(element, () => h2iSvg(element, opts));
}

/** Renders the canvas under `root` to a PNG data URL. Same options as `toSvg`; `pixelRatio` defaults to 2. */
export function toPng(root: HTMLElement, options?: ExportOptions): Promise<string> {
  const { element, options: opts } = buildCaptureOptions(root, options, 2);
  return withThemeVariables(element, () => h2iPng(element, opts));
}
