import { expect } from "@playwright/test";

import {
  boxOf,
  HEADER_HEIGHT,
  isLarge,
  scrollTo,
  test,
  windowHeight,
} from "./page";

/** From this width, the window is also tall enough for all filters. */
const VERY_LARGE = 2560;

test("the page does not scroll sideways", async ({ page }) => {
  const extra = await page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return scrollWidth - clientWidth;
  });
  expect(extra).toBeLessThanOrEqual(0);
});

test("the header stays and the filter panel fills the height below it", async ({
  page,
}) => {
  test.skip(!isLarge(page), "Only for large screens");
  const panel = page.locator("aside");
  const height = await windowHeight(page);

  for (const y of [0, 30, 1000]) {
    await scrollTo(page, y);
    await expect(page.locator("h1")).toBeInViewport({ ratio: 1 });
    const { y: top, bottom } = await boxOf(panel);
    expect(top).toBeCloseTo(HEADER_HEIGHT, 0);
    // On a very tall window, the panel is shorter because all filters are visible.
    const hidden = await panel
      .locator("> div")
      .evaluate((list) => list.scrollHeight - list.clientHeight);
    // "chromium large screen" must stay tall enough, or no project checks the shorter panel.
    if ((page.viewportSize()?.width ?? 0) >= VERY_LARGE) expect(hidden).toBe(0);
    if (hidden > 0) expect(bottom).toBeCloseTo(height, 0);
    else expect(bottom).toBeLessThanOrEqual(height);
  }
});

test("the header scrolls away on a small screen", async ({ page }) => {
  test.skip(isLarge(page), "Only for small screens");
  await scrollTo(page, 1000);
  await expect(page.locator("h1")).not.toBeInViewport();
  await expect(page.locator("aside")).toBeHidden();
});

for (const y of [40, 1000]) {
  test(`a filter shows the first results after scrolling ${y} px`, async ({
    page,
  }) => {
    await scrollTo(page, y);
    if (isLarge(page)) {
      await page
        .locator("aside")
        .getByRole("button", { name: /^Rock/ })
        .click();
    } else {
      // A normal click would first scroll back to the button.
      await page
        .getByRole("button", { name: "Filters", exact: true })
        .dispatchEvent("click");
      const dialog = page.getByRole("dialog", { name: "Filters" });
      await dialog.getByRole("button", { name: /^Rock/ }).click();
      await dialog.getByRole("button", { name: /^Show/ }).click();
      await expect(dialog).toHaveCount(0);
    }
    await expect(page).toHaveURL(/genre=rock/);

    const header = isLarge(page) ? HEADER_HEIGHT : 0;
    const search = page.getByRole("searchbox");
    await expect
      .poll(async () => (await boxOf(search)).y)
      .toBeGreaterThanOrEqual(header);
    expect((await boxOf(search)).y).toBeLessThan(header + 130);
  });
}

test("the header does not cover a card with the keyboard focus", async ({
  page,
}) => {
  test.skip(!isLarge(page), "Only for large screens");
  await scrollTo(page, 1000);
  const card = page.locator("main li a").first();
  await card.focus();
  await expect
    .poll(async () => (await boxOf(card)).y)
    .toBeGreaterThanOrEqual(HEADER_HEIGHT - 1);
});
