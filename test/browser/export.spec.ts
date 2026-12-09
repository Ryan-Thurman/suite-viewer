import { expect, type Page, test } from "@playwright/test";

type Scope = "viewport" | "diagram";
type Theme = "light" | "dark";

/** Opens the fixture and waits until ELK has laid out and the canvas has stopped moving. */
async function open(page: Page, theme: Theme) {
  await page.goto(`/?theme=${theme}`);
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
  await page.waitForFunction(() => window.canvas !== null);
  // fitView runs after layout: wait until the viewport transform is unchanged for a few frames.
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

/** Zooms in so the viewport shows only part of the diagram, making the two scopes differ. */
async function zoomIn(page: Page) {
  const box = (await page.locator(".react-flow").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -400);
  await page.keyboard.up("Control");
  await page.waitForTimeout(300);
}

/** Loads the export into an <img> so SVG and PNG are both compared as pixels; returns its natural size. */
async function rasterize(page: Page, href: string) {
  const size = await page.evaluate(async (src) => {
    document.body.innerHTML = "";
    const img = new Image();
    img.id = "export";
    img.style.cssText = "display:block;margin:0";
    img.src = src;
    await img.decode();
    document.body.append(img);
    return { width: img.naturalWidth, height: img.naturalHeight };
  }, href);
  return size;
}

/** Mean luminance (0-255) of the image's top-left 8x8 block, which is canvas background in every case. */
async function cornerLuminance(page: Page) {
  return page.evaluate(() => {
    const img = document.getElementById("export") as HTMLImageElement;
    const c = document.createElement("canvas");
    c.width = c.height = 8;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, 8, 8, 0, 0, 8, 8);
    const d = ctx.getImageData(0, 0, 8, 8).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4)
      sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    return sum / 64;
  });
}

for (const format of ["svg", "png"] as const) {
  for (const scope of ["viewport", "diagram"] as const satisfies Scope[]) {
    for (const theme of ["light", "dark"] as const satisfies Theme[]) {
      test(`${format} ${scope} export, ${theme} theme`, async ({ page }) => {
        await open(page, theme);
        if (scope === "viewport") await zoomIn(page);

        const href = await page.evaluate(
          ([f, s]) =>
            f === "svg"
              ? window.canvas!.toSvg({ scope: s as Scope })
              : window.canvas!.toPng({ scope: s as Scope, pixelRatio: 1 }),
          [format, scope],
        );
        expect(href.startsWith(format === "svg" ? "data:image/svg+xml" : "data:image/png")).toBe(
          true,
        );
        expect(href.length).toBeGreaterThan(2000);

        const size = await rasterize(page, href);
        if (scope === "viewport") expect(size).toEqual({ width: 900, height: 600 });
        else {
          expect(size.width).toBeGreaterThan(200);
          expect(size.width).toBeLessThanOrEqual(4096);
          expect(size.height).toBeGreaterThan(100);
          expect(size.height).toBeLessThanOrEqual(4096);
        }
        const luminance = await cornerLuminance(page);
        if (theme === "dark") expect(luminance).toBeLessThan(80);
        else expect(luminance).toBeGreaterThan(175);

        await expect(page.locator("#export")).toHaveScreenshot(`${format}-${scope}-${theme}.png`);
      });
    }
  }
}
