import { cleanup, render, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { syntheticModel } from "../../test/fixture";

vi.mock("html-to-image", () => ({
  toSvg: vi.fn(async () => "data:image/svg+xml;mock"),
  toPng: vi.fn(async () => "data:image/png;mock"),
}));

import * as h2i from "html-to-image";
import { buildCaptureOptions, computeDiagramFrame, exportFilter, toPng, toSvg } from "./export";
import { GraphCanvas, type GraphCanvasHandle } from "./GraphCanvas";

beforeAll(() => {
  class RO {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  // biome-ignore lint/suspicious/noExplicitAny: test shims
  (globalThis as any).ResizeObserver = RO;
  // biome-ignore lint/suspicious/noExplicitAny: test shims
  (globalThis as any).DOMMatrixReadOnly = class {
    m22 = 1;
  };
});
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

function fakeRoot() {
  const root = document.createElement("div");
  root.style.setProperty("--vw-canvas", " #101010 ");
  const vp = document.createElement("div");
  vp.className = "react-flow__viewport";
  root.append(vp);
  document.body.append(root);
  return { root, vp };
}

describe("computeDiagramFrame", () => {
  it("fits bounds plus padding at scale 1", () => {
    const f = computeDiagramFrame({ x: 100, y: 50, width: 400, height: 200 }, { padding: 10 });
    expect(f.width).toBe(420);
    expect(f.height).toBe(220);
    expect(f.transform).toBe("translate(-90px, -40px) scale(1)");
  });
  it("scales down to the caps", () => {
    const f = computeDiagramFrame(
      { x: 0, y: 0, width: 1000, height: 500 },
      { padding: 0, maxWidth: 500 },
    );
    expect(f.width).toBe(500);
    expect(f.height).toBe(250);
    expect(f.transform).toBe("translate(0px, 0px) scale(0.5)");
  });
  it("keeps padding unscaled when the caps apply", () => {
    const f = computeDiagramFrame(
      { x: 0, y: 0, width: 1000, height: 500 },
      { padding: 20, maxWidth: 540 },
    );
    expect(f.width).toBe(540);
    expect(f.height).toBe(290);
    expect(f.transform).toBe("translate(20px, 20px) scale(0.5)");
  });
  it("rejects empty bounds", () => {
    expect(() => computeDiagramFrame({ x: 0, y: 0, width: 0, height: 0 })).toThrow();
  });
});

describe("exportFilter", () => {
  const el = (cls: string) => {
    const e = document.createElement("div");
    e.className = cls;
    return e;
  };
  it("drops chrome and the background by default", () => {
    const f = exportFilter();
    for (const c of ["minimap", "controls", "panel", "attribution", "background"]) {
      expect(f(el(`react-flow__${c}`))).toBe(false);
    }
    expect(f(el("react-flow__node"))).toBe(true);
    expect(f(document.createTextNode("x") as unknown as HTMLElement)).toBe(true);
  });
  it("can keep the background", () => {
    expect(exportFilter(true)(el("react-flow__background"))).toBe(true);
    expect(exportFilter(true)(el("react-flow__minimap"))).toBe(false);
  });
});

describe("toSvg / toPng", () => {
  it("viewport scope captures the root with defaults", async () => {
    const { root } = fakeRoot();
    expect(await toSvg(root)).toBe("data:image/svg+xml;mock");
    const [el, opts] = vi.mocked(h2i.toSvg).mock.calls[0];
    expect(el).toBe(root);
    expect(opts?.pixelRatio).toBe(1);
    expect(opts?.backgroundColor).toBe("#101010");
    expect(opts?.style).toBeUndefined();
    expect(opts?.filter).toBeTypeOf("function");
  });

  it("png defaults to pixelRatio 2 and honors transparent", async () => {
    const { root } = fakeRoot();
    await toPng(root, { background: "transparent" });
    const [, opts] = vi.mocked(h2i.toPng).mock.calls[0];
    expect(opts?.pixelRatio).toBe(2);
    expect(opts?.backgroundColor).toBeUndefined();
  });

  it("diagram scope captures the viewport element with size and transform", async () => {
    const { root, vp } = fakeRoot();
    await toPng(root, {
      scope: "diagram",
      padding: 0,
      bounds: { x: 20, y: 30, width: 300, height: 100 },
      background: "#fff",
    });
    const [el, opts] = vi.mocked(h2i.toPng).mock.calls[0];
    expect(el).toBe(vp);
    expect(opts?.width).toBe(300);
    expect(opts?.height).toBe(100);
    expect(opts?.style?.transform).toBe("translate(-20px, -30px) scale(1)");
    expect(opts?.backgroundColor).toBe("#fff");
  });

  describe("pinned theme variables", () => {
    const diagram = { scope: "diagram", bounds: { x: 0, y: 0, width: 100, height: 50 } } as const;
    afterEach(() => document.body.replaceChildren());

    it("pins them on the captured element only while capturing", async () => {
      const { root, vp } = fakeRoot();
      root.style.setProperty("--vw-edge", "#123456");
      let during = "";
      vi.mocked(h2i.toSvg).mockImplementationOnce(async () => {
        during = vp.style.getPropertyValue("--vw-edge");
        return "data:image/svg+xml;mock";
      });
      await toSvg(root, diagram);
      expect(during).toBe("#123456");
      expect(vp.style.getPropertyValue("--vw-edge")).toBe("");
    });

    it("unpins when the capture throws", async () => {
      const { root, vp } = fakeRoot();
      root.style.setProperty("--vw-edge", "#123456");
      vi.mocked(h2i.toSvg).mockRejectedValueOnce(new Error("boom"));
      await expect(toSvg(root, diagram)).rejects.toThrow("boom");
      expect(vp.style.getPropertyValue("--vw-edge")).toBe("");
    });

    it("leaves a value the element already sets inline alone", async () => {
      const { root, vp } = fakeRoot();
      root.style.setProperty("--vw-edge", "#123456");
      vp.style.setProperty("--vw-edge", "#abcdef");
      await toSvg(root, diagram);
      expect(vp.style.getPropertyValue("--vw-edge")).toBe("#abcdef");
    });

    it("keeps the pin until the last overlapping export finishes", async () => {
      const { root, vp } = fakeRoot();
      root.style.setProperty("--vw-edge", "#123456");
      let release = () => {};
      vi.mocked(h2i.toSvg).mockImplementationOnce(
        () => new Promise((r) => (release = () => r("slow"))),
      );
      const slow = toSvg(root, diagram);
      await toPng(root, diagram); // starts and finishes while the first is still running
      expect(vp.style.getPropertyValue("--vw-edge")).toBe("#123456");
      release();
      await slow;
      expect(vp.style.getPropertyValue("--vw-edge")).toBe("");
    });
  });

  it("diagram scope needs bounds", () => {
    const { root } = fakeRoot();
    expect(() => buildCaptureOptions(root, { scope: "diagram" })).toThrow(/bounds/);
  });
});

describe("GraphCanvas ref handle", () => {
  it("exposes export methods that call through, diagram scope with bounds", async () => {
    const ref = createRef<GraphCanvasHandle>();
    const { container } = render(
      <div style={{ width: 800, height: 600 }}>
        <GraphCanvas ref={ref} model={syntheticModel} layout="band" minimap={false} />
      </div>,
    );
    await waitFor(() =>
      expect(container.querySelectorAll(".react-flow__node").length).toBeGreaterThan(0),
    );
    expect(ref.current).not.toBeNull();
    expect(await ref.current?.toSvg()).toBe("data:image/svg+xml;mock");
    expect(vi.mocked(h2i.toSvg).mock.calls[0][0]).toBe(container.querySelector(".vw-root"));
    expect(await ref.current?.toPng({ scope: "diagram" })).toBe("data:image/png;mock");
    const [el, opts] = vi.mocked(h2i.toPng).mock.calls[0];
    expect(el).toBe(container.querySelector(".react-flow__viewport"));
    expect(opts?.width).toBeGreaterThan(0);
  });

  it("restores onlyRenderVisibleElements after a failing and an overlapping capture", async () => {
    const ref = createRef<GraphCanvasHandle>();
    const { container } = render(
      <div style={{ width: 800, height: 600 }}>
        <GraphCanvas ref={ref} model={syntheticModel} layout="band" minimap={false} />
      </div>,
    );
    await waitFor(() =>
      expect(container.querySelectorAll(".react-flow__node").length).toBeGreaterThan(0),
    );
    vi.mocked(h2i.toPng).mockRejectedValueOnce(new Error("boom"));
    await expect(ref.current?.toPng({ scope: "diagram" })).rejects.toThrow("boom");
    await Promise.all([
      ref.current?.toSvg({ scope: "diagram" }),
      ref.current?.toPng({ scope: "diagram" }),
    ]);
    expect(h2i.toSvg).toHaveBeenCalledTimes(1);
  });
});
