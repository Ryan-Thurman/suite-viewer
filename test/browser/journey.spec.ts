import { expect, type Page, test } from "@playwright/test";
import { settle } from "./helpers";

// Fixture ?journey: the route n0, n1, n4 over the edges e1 and e4.
const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("keyboard focus stays visible on the active step", async ({ page }) => {
  await page.goto("/?journey");
  await settle(page);
  const active = node(page, "n0");
  await expect(active).toHaveClass(/vw-journey-active/);
  await expect(active).toHaveCSS("outline-style", "solid");
  // Keyboard modality first, so that .focus() matches :focus-visible.
  await page.keyboard.press("Shift");
  await active.focus();
  await expect(active).toHaveCSS("outline-style", "double");
});

test("stepping to an end keeps keyboard focus on the button", async ({ page }) => {
  await page.goto("/?journey");
  await settle(page);
  const next = button(page, "Next step");
  await next.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(next).toHaveAttribute("aria-disabled", "true");
  await expect(next).toBeFocused();
});

test("visited dashed edges are solid, and route edges take no flow", async ({ page }) => {
  await page.goto("/?journey&lines");
  await settle(page);
  const line = page.locator('.react-flow__edge[data-id="e4"] .react-flow__edge-path');
  await expect(line).not.toHaveCSS("stroke-dasharray", "none");
  await button(page, "Next step").click();
  await button(page, "Next step").click();
  await expect(line).toHaveCSS("stroke-dasharray", "none");
  // n1 has four edges, two of them (e1, e4) on the route.
  await settle(page);
  await node(page, "n1").hover();
  await expect(page.locator(".vw-edge-flow")).toHaveCount(2);
  await expect(page.locator('.react-flow__edge[data-id="e4"] .vw-edge-flow')).toHaveCount(0);
});
