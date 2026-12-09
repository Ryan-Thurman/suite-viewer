import { expect, type Page } from "@playwright/test";

/** Waits until the canvas has nodes, ELK has laid out and the viewport transform has stopped changing. */
export async function settle(page: Page) {
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
  await page.waitForFunction(() => window.canvas != null);
  // fitView runs after layout: wait until the transform is unchanged for a few frames.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const vp = document.querySelector<HTMLElement>(".react-flow__viewport")!;
        let last = "";
        let same = 0;
        const tick = () => {
          const now = vp.style.transform;
          same = now === last ? same + 1 : 0;
          last = now;
          if (same >= 10) resolve();
          else requestAnimationFrame(tick);
        };
        tick();
      }),
  );
}

/** Ctrl+wheel zoom over the canvas centre (negative `delta` zooms in), then waits for it to settle. */
export async function zoom(page: Page, delta: number) {
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, delta);
  await page.keyboard.up("Control");
  await settle(page);
}
