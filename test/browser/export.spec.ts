import { expect, type Page, test } from "@playwright/test";
import { settle, zoom } from "./helpers";

type Scope = "viewport" | "diagram";
type Theme = "light" | "dark";

/** Opens the fixture and waits until it has laid out and stopped moving. */
async function open(page: Page, theme: Theme) {
  await page.goto(`/?theme=${theme}`);
  await settle(page);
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

/** The fixture's edge color: `--vw-tone-bad`, which nothing else in the fixture uses, as [r, g, b]. */
async function edgeColor(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--vw-tone-bad)";
    document.querySelector(".vw-root")!.append(probe);
    const rgb = getComputedStyle(probe).color.match(/\d+/g)!.map(Number);
    probe.remove();
    return rgb;
  });
}

/**
 * Counts pixels of the export close to `want`. A missing edge fails this on its own, independent of
 * the platform-specific snapshot.
 */
async function countPixels(page: Page, want: number[]) {
  return page.evaluate((want) => {
    const img = document.getElementById("export") as HTMLImageElement;
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if ([0, 1, 2].every((k) => Math.abs(d[i + k] - want[k]) <= 24)) n++;
    }
    return n;
  }, want);
}

for (const format of ["svg", "png"] as const) {
  for (const scope of ["viewport", "diagram"] as const satisfies Scope[]) {
    for (const theme of ["light", "dark"] as const satisfies Theme[]) {
      test(`${format} ${scope} export, ${theme} theme`, async ({ page }) => {
        await open(page, theme);
        if (scope === "viewport") await zoom(page, -400);

        const color = await edgeColor(page);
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

        const edges = await countPixels(page, color);
        // The zoomed viewport shows few edge pixels, and how many varies with the platform (about 10 on
        // Linux CI, hundreds on macOS), so it only asserts presence; the diagram scope asserts volume.
        expect(edges).toBeGreaterThan(scope === "viewport" ? 0 : 1000);

        await expect(page.locator("#export")).toHaveScreenshot(`${format}-${scope}-${theme}.png`);
      });
    }
  }
}
