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
