import {
  test as base,
  expect,
  type Locator,
  type Page,
} from "@playwright/test";

/** From this width, the filters are in a panel beside the grid and the header stays visible. */
const LARGE = 1024;

export const HEADER_HEIGHT = 64;

export const isLarge = (page: Page) =>
  (page.viewportSize()?.width ?? 0) >= LARGE;

/** Opens the home page. Nothing is loaded from YouTube. */
export const test = base.extend({
  page: async ({ page }, runTest) => {
    await page.route(/ytimg\.com/, (route) => route.abort());
    await page.route(/youtube-nocookie\.com/, (route) =>
      route.fulfill({ contentType: "text/html", body: "player" }),
    );
    await page.goto("/");
    // React is ready when it has added its properties to the HTML. A click before that is a real link.
    await page.waitForFunction(() => {
      const card = document.querySelector("main li a");
      return card && Object.keys(card).some((key) => key.startsWith("__react"));
    });
    await runTest(page);
  },
});

export async function scrollTo(page: Page, y: number) {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await expect.poll(() => scrollPosition(page)).toBeCloseTo(y, -1);
}

export const scrollPosition = (page: Page) =>
  page.evaluate(() => window.scrollY);

export const windowHeight = (page: Page) =>
  page.evaluate(() => window.innerHeight);

/** The position in the window. Fails if the element is not rendered. */
export async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`${locator.toString()} is not rendered`);
  return { ...box, bottom: box.y + box.height };
}

/** The area that scrolls in an open window. */
export const scrollArea = (dialog: Locator) =>
  dialog.locator("> div > div").last();
