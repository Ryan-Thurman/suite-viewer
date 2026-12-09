import { expect, test } from "@playwright/test";

test("Tab to an off-screen node pans the canvas to it and focuses it", async ({ page }) => {
  await page.goto("/");
  const nodes = page.locator(".react-flow__node");
  await expect(nodes.first()).toBeVisible();
  await page.waitForTimeout(500); // let fitView settle

  // Zoom in so most of the diagram is outside the viewport (and so outside the DOM).
  const canvas = page.locator(".react-flow");
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -600);
  await page.keyboard.up("Control");
  await page.waitForTimeout(300);

  const rendered = await nodes.count();
  expect(rendered).toBeGreaterThan(0);
  expect(rendered).toBeLessThan(24);

  // Start from the first rendered node and Tab on until focus leaves the rendered set.
  const seen = new Set<string>(
    await nodes.evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.id!)),
  );
  await nodes.first().focus();
  let target = "";
  for (let i = 0; i < 40 && !target; i++) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(150);
    const id = await page.evaluate(() => (document.activeElement as HTMLElement)?.dataset.id ?? "");
    if (id && !seen.has(id)) target = id;
  }
  expect(target, "Tab reached a node that was not rendered before").not.toBe("");

  // The focused element is that node, and its box lies inside the visible canvas.
  await expect
    .poll(async () =>
      page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.id ?? ""),
    )
    .toBe(target);
  const active = page.locator(`.react-flow__node[data-id="${target}"]`);
  await expect(active).toBeFocused();
  await expect
    .poll(async () => {
      const n = (await active.boundingBox())!;
      const c = (await canvas.boundingBox())!;
      return (
        n.x >= c.x &&
        n.y >= c.y &&
        n.x + n.width <= c.x + c.width &&
        n.y + n.height <= c.y + c.height
      );
    })
    .toBe(true);
});
