import { expect, type Page, test } from "@playwright/test";
import { settle } from "./helpers";

// Fixture: n0 → n1..n3, n1 → n4..n6, so n1 has one incoming and three outgoing edges.
const flows = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<SVGPathElement>(".vw-edge-flow")].map((p) => ({
      dir: p.classList.contains("vw-edge-flow-out") ? "out" : "in",
      pathLength: p.getAttribute("pathLength"),
      animation: getComputedStyle(p).animationName,
      dash: getComputedStyle(p).strokeDasharray,
      stroke: getComputedStyle(p).stroke,
    })),
  );
const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);

test("hover animates the one-hop edges, one color per direction, and stops on leave", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await settle(page);
  expect(await flows(page)).toEqual([]);

  await node(page, "n1").hover();
  await expect.poll(async () => (await flows(page)).length).toBe(4);
  const list = await flows(page);
  expect(list.filter((f) => f.dir === "in")).toHaveLength(1);
  expect(list.filter((f) => f.dir === "out")).toHaveLength(3);
  for (const f of list) {
    expect(f.pathLength).toBe("1");
    expect(f.animation).toBe("vw-edge-flow");
    expect(f.dash).not.toBe("none");
  }
  const strokeIn = list.find((f) => f.dir === "in")!.stroke;
  const strokeOut = list.find((f) => f.dir === "out")!.stroke;
  expect(strokeIn).not.toBe(strokeOut);

  await page.mouse.move(2, 2);
  await expect.poll(async () => (await flows(page)).length).toBe(0);
});

test("keyboard focus drives the flow and blur clears it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await settle(page);
  await page.mouse.move(2, 2);
  await node(page, "n1").focus();
  await expect.poll(async () => (await flows(page)).length).toBe(4);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await expect.poll(async () => (await flows(page)).length).toBe(0);
});

test("prefers-reduced-motion and the still setting draw the flow without motion", async ({
  page,
}) => {
  // The suite default is reducedMotion: "reduce".
  await page.goto("/");
  await settle(page);
  await node(page, "n1").hover();
  await expect.poll(async () => (await flows(page)).length).toBe(4);
  for (const f of await flows(page)) expect([f.animation, f.dash]).toEqual(["none", "none"]);

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/?flow=still");
  await settle(page);
  await node(page, "n1").hover();
  await expect.poll(async () => (await flows(page)).length).toBe(4);
  for (const f of await flows(page)) expect([f.animation, f.dash]).toEqual(["none", "none"]);
});

test('edgeFlow "off" draws no flow', async ({ page }) => {
  await page.goto("/?flow=off");
  await settle(page);
  await node(page, "n1").hover();
  await page.waitForTimeout(200);
  expect(await flows(page)).toEqual([]);
});

test("real Tab navigation drives the flow, a mouse click does not keep it", async ({ page }) => {
  await page.goto("/");
  await settle(page);
  // Tab only, no .focus(): React Flow's edges are stops ahead of the cards.
  for (const [id, count] of [
    ["n0", 3],
    ["n1", 4],
  ] as const) {
    const target = node(page, id);
    for (let i = 0; i < 40 && !(await target.evaluate((el) => el === document.activeElement)); i++)
      await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
    await expect.poll(async () => (await flows(page)).length).toBe(count);
  }

  await page.mouse.click(2, 2);
  await expect.poll(async () => (await flows(page)).length).toBe(0);
  await node(page, "n1").click();
  await expect.poll(async () => (await flows(page)).length).toBe(4);
  await page.mouse.move(2, 2);
  await expect(node(page, "n1")).toBeFocused();
  await expect.poll(async () => (await flows(page)).length).toBe(0);
});

test("a focused card that scrolls out of view stops the flow for good", async ({ page }) => {
  await page.goto("/");
  await settle(page);
  await node(page, "n1").focus();
  await expect.poll(async () => (await flows(page)).length).toBe(4);
  // Zoom about a corner until n1 is unmounted, then back. The browser sends no blur for it.
  await page.mouse.move(880, 20);
  const wheel = async (delta: number) => {
    for (let i = 0; i < 12; i++) await page.mouse.wheel(0, delta);
    await page.waitForTimeout(300); // not settle(): no node may be left to wait for
  };
  await wheel(-300);
  await expect(node(page, "n1")).toHaveCount(0);
  await expect.poll(async () => (await flows(page)).length).toBe(0);
  await wheel(300);
  await page.mouse.move(2, 2);
  await expect(node(page, "n1")).toHaveCount(1);
  await expect.poll(async () => (await flows(page)).length).toBe(0);
});

test("the still flow leaves dashed and dotted edges recognizable", async ({ page }) => {
  await page.goto("/?lines&flow=still");
  await settle(page);
  await node(page, "n1").hover();
  await expect.poll(async () => (await flows(page)).length).toBe(4);
  for (const id of ["e4", "e5"]) {
    const [base, overlay] = await page
      .locator(`.react-flow__edge[data-id="${id}"]`)
      .evaluate((edge) =>
        [".react-flow__edge-path", ".vw-edge-flow"].map((selector) => {
          const style = getComputedStyle(edge.querySelector(selector)!);
          return {
            dash: style.strokeDasharray,
            width: Number.parseFloat(style.strokeWidth),
            opacity: Number(style.strokeOpacity),
          };
        }),
      );
    expect(base.dash).not.toBe("none");
    expect(overlay.opacity).toBeLessThan(0.5);
    expect(overlay.width).toBeGreaterThan(base.width);
  }
});
