import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ViewModel } from "../model/types";
import { focusEdges } from "./focusEdges";
import { GraphCanvas, isFocusVisible } from "./GraphCanvas";

// Which node drives the edge flow: the `active` argument of the last focusEdges call.
vi.mock("./focusEdges", async (importOriginal) => {
  const real = await importOriginal<typeof import("./focusEdges")>();
  return { focusEdges: vi.fn(real.focusEdges) };
});
const active = () => vi.mocked(focusEdges).mock.lastCall?.[1];

beforeAll(() => {
  class RO {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  // jsdom lacks the browser APIs React Flow measures with.
  // biome-ignore lint/suspicious/noExplicitAny: test shims
  (globalThis as any).ResizeObserver = RO;
  // biome-ignore lint/suspicious/noExplicitAny: test shims
  (globalThis as any).DOMMatrixReadOnly = class {
    m22 = 1;
  };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const card = (id: string, extra: object = {}) => ({ id, kind: "service", title: id, ...extra });
const model: ViewModel = {
  version: 1,
  id: "flow",
  nodes: [
    card("g", { kind: "group" }),
    card("c", { parent: "g" }),
    card("a", { lane: "l" }),
    card("b", { lane: "l" }),
  ],
  edges: [{ id: "ab", source: "a", target: "b" }],
  lanes: [{ id: "l", title: "Lane" }],
};

async function mount(layout: "band" | "lane" = "band", m: ViewModel = model) {
  const view = render(<GraphCanvas model={m} layout={layout} minimap={false} />);
  const wrapper = (id: string) =>
    view.container.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!;
  await waitFor(() => expect(wrapper("b")).not.toBeNull());
  return { ...view, wrapper };
}

describe("GraphCanvas active node", () => {
  it("takes keyboard focus but not focus from a mouse click", async () => {
    const { wrapper } = await mount();
    wrapper("a").focus();
    await waitFor(() => expect(active()).toBe("a"));

    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, s) {
      return s === ":focus-visible" ? false : matches.call(this, s);
    });
    wrapper("b").focus();
    await waitFor(() => expect(active()).toBeNull());
  });

  it("counts any focus where :focus-visible is not supported", () => {
    const el = {
      matches: () => {
        throw new SyntaxError("unknown pseudo-class");
      },
    } as unknown as Element;
    expect(isFocusVisible(el)).toBe(true);
  });

  it("lets a hovered card win over the focused one, then returns to it", async () => {
    const { wrapper } = await mount();
    wrapper("a").focus();
    fireEvent.mouseEnter(wrapper("b"));
    await waitFor(() => expect(active()).toBe("b"));
    fireEvent.mouseLeave(wrapper("b"));
    await waitFor(() => expect(active()).toBe("a"));
  });

  it.each([
    ["a frame", "band", "g"],
    ["a lane", "lane", "vw-lane:l"],
  ] as const)("keeps the focused card while %s is hovered", async (_, layout, id) => {
    const { wrapper, container } = await mount(layout);
    const other =
      layout === "lane"
        ? container.querySelector<HTMLElement>(".react-flow__node-lane")!
        : wrapper(id);
    wrapper("a").focus();
    await waitFor(() => expect(active()).toBe("a"));
    fireEvent.mouseEnter(other);
    expect(active()).toBe("a");
  });

  it.each([
    ["focused", (el: HTMLElement) => el.focus()],
    ["hovered", (el: HTMLElement) => fireEvent.mouseEnter(el)],
  ])("drops a %s card that the model removes, also when its id comes back", async (_, take) => {
    const { wrapper, rerender } = await mount();
    take(wrapper("a"));
    await waitFor(() => expect(active()).toBe("a"));

    const without = { ...model, nodes: model.nodes.filter((n) => n.id !== "a"), edges: [] };
    rerender(<GraphCanvas model={without} layout="band" minimap={false} />);
    await waitFor(() => expect(wrapper("a")).toBeNull());
    expect(active()).toBeNull();

    rerender(<GraphCanvas model={{ ...model }} layout="band" minimap={false} />);
    await waitFor(() => expect(wrapper("a")).not.toBeNull());
    expect(active()).toBeNull();
  });

  it('drops a focused "+N more" card when it expands', async () => {
    const { wrapper } = await mount("band", {
      version: 1,
      id: "more",
      nodes: [card("b"), card("m", { kind: "more", moreOf: ["c"] }), card("c")],
      edges: [],
    });
    wrapper("m").focus();
    await waitFor(() => expect(active()).toBe("m"));
    fireEvent.keyDown(wrapper("m"), { key: "Enter" });
    await waitFor(() => expect(wrapper("m")).toBeNull());
    expect(active()).toBeNull();
  });
});
