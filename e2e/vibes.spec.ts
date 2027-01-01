import { expect, type Page } from "@playwright/test";

import { TAGS } from "../src/lib/vocabulary.ts";
import { boxOf, isLarge, scrollArea, test } from "./page";

/** The filters are in a window on a small screen, and in a panel on a large one. */
async function openFilters(page: Page) {
  if (isLarge(page)) return page.locator("aside");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  return page.getByRole("dialog", { name: "Filters" });
}

const cards = (page: Page) => page.locator("main li a");

const vibeNames = TAGS.filter(({ facet }) => facet === "vibe")
  .map(({ label }) => label)
  .join("|");

test("a vibe in the filters shows only the concerts with this vibe", async ({
  page,
}) => {
  const filters = await openFilters(page);
  const headings = filters.getByRole("heading", { level: 2 });
  await expect(
    headings.filter({ hasText: /^(Genre|Vibe|Instrument)$/ }),
  ).toHaveText(["Genre", "Vibe", "Instrument"]);

  // The most common first: one more sample is joyful than calm. See e2e/seed.ts.
  const vibes = filters
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Vibe" }) })
    .getByRole("button");
  await expect(vibes.nth(0)).toHaveText(/^Joyful/);
  await expect(vibes.nth(1)).toHaveText(/^Calm/);

  await filters.getByRole("button", { name: /^Calm/ }).click();
  await expect(page).toHaveURL("/?vibe=calm");
  if (!isLarge(page)) {
    await filters.getByRole("button", { name: /^Show/ }).click();
  }
  // Only the samples 1, 11, 21 and so on are calm. See e2e/seed.ts.
  await expect(cards(page)).toHaveCount(12);
  await expect(cards(page).first()).toContainText("Sample 0001");
});

test("a vibe in the concert window is before the genres and filters by it", async ({
  page,
}) => {
  await cards(page).nth(0).dispatchEvent("click");
  const dialog = page.getByRole("dialog");
  const calm = dialog.getByRole("button", { name: "Calm", exact: true });
  const vibe = await boxOf(calm);
  const genre = await boxOf(
    dialog.getByRole("button", { name: "Rock", exact: true }),
  );
  // On a phone, all tags are in one line.
  expect(vibe.y < genre.y || vibe.x < genre.x).toBe(true);
  const area = await boxOf(dialog);
  expect(vibe.x).toBeGreaterThanOrEqual(area.x);

  // The content of the window scrolls in its own area, not in the document.
  const extra = await scrollArea(dialog).evaluate(
    ({ scrollWidth, clientWidth }) => scrollWidth - clientWidth,
  );
  expect(extra).toBeLessThanOrEqual(0);

  await calm.click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL("/?vibe=calm");
});

test("a concert without a vibe shows only its other tags", async ({ page }) => {
  // The tenth sample has no vibe.
  await page.goto("/?concert=sample-0010");
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("button", { name: "Show description" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Electronic", exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", {
      name: new RegExp(`^(${vibeNames})$`),
    }),
  ).toHaveCount(0);
});
