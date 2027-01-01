import { expect, type Locator, type Page } from "@playwright/test";

import {
  boxOf,
  isLarge,
  scrollArea,
  scrollPosition,
  scrollTo,
  test,
  waitForReact,
  windowHeight,
} from "./page";

/** From this width, the concert window does not cover the whole screen. */
const FLOATING = 640;

async function openConcert(page: Page) {
  await scrollTo(page, 300);
  // A normal click could first scroll the page.
  await page.locator("main li a").nth(8).dispatchEvent("click");
  return page.getByRole("dialog");
}

/** The id of the concert in the window. The URL changes earlier than the window. */
async function shownId(dialog: Locator) {
  const player = await dialog.locator("iframe").getAttribute("src");
  return player?.split("/").at(-1);
}

test("the concert window is visible and fits the screen", async ({ page }) => {
  const dialog = await openConcert(page);
  await expect(dialog).toBeVisible();

  const height = await windowHeight(page);
  const box = await boxOf(dialog);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.bottom).toBeLessThanOrEqual(height + 1);

  const player = await boxOf(dialog.locator("iframe"));
  expect(player.width).toBeGreaterThan(250);
  expect(player.width / player.height).toBeCloseTo(16 / 9, 1);
  expect(player.y).toBeGreaterThan(box.y);
  expect(player.y).toBeLessThan(box.bottom - 100);

  if ((page.viewportSize()?.width ?? 0) < FLOATING) {
    expect(box.height).toBeCloseTo(height, 0);
  } else {
    // No empty space below the content.
    const empty = await scrollArea(dialog).evaluate(
      (area) =>
        area.clientHeight -
        (area.firstElementChild?.getBoundingClientRect().height ?? 0),
    );
    expect(empty).toBeLessThanOrEqual(1);
  }
});

test("the description opens without moving the player", async ({ page }) => {
  const dialog = await openConcert(page);
  const player = dialog.locator("iframe");
  const before = await boxOf(player);

  // The click scrolls down to the button if it is not visible.
  await dialog.getByRole("button", { name: "Show description" }).click();
  await expect(dialog.getByText("A line of the description.")).toBeVisible();

  const area = scrollArea(dialog);
  await area.evaluate((element) => element.scrollTo(0, element.scrollHeight));
  await expect(dialog.getByText("A line of the description.")).toBeInViewport();
  await area.evaluate((element) => element.scrollTo(0, 0));

  const after = await boxOf(player);
  expect(after.y).toBeCloseTo(before.y, 0);
  expect(after.width).toBeCloseTo(before.width, 0);
  expect((await boxOf(dialog)).bottom).toBeLessThanOrEqual(
    (await windowHeight(page)) + 1,
  );
});

test("the concert window has matching buttons for YouTube, the website and favourites", async ({
  page,
}) => {
  const cards = page.locator("main li a");
  const dialog = page.getByRole("dialog");
  const youtube = dialog.getByRole("link", { name: "Watch on YouTube" });
  const website = dialog.getByRole("link", { name: "Visit website" });

  // Only the first sample of e2e/seed.ts has a website.
  await cards.nth(0).dispatchEvent("click");
  await expect(website).toHaveAttribute("href", "https://example.com/");
  await expect(website).toHaveAttribute("target", "_blank");
  await expect(youtube).toHaveAttribute("target", "_blank");

  // The buttons are in one line, also with the other text of the third button. Only a phone shows the
  // date above them.
  const isPhone = (page.viewportSize()?.width ?? 0) < FLOATING;
  const middle = ({ y, height }: { y: number; height: number }) =>
    y + height / 2;
  async function checkLine(favourite: Locator) {
    const area = await boxOf(dialog);
    const date = await boxOf(dialog.getByText(/K views · 20:34$/));
    const first = await boxOf(youtube);
    for (const button of [youtube, website, favourite]) {
      const box = await boxOf(button);
      expect(box.height).toBeCloseTo(first.height, 0);
      expect(box.y).toBeCloseTo(first.y, 0);
      expect(box.x).toBeGreaterThanOrEqual(area.x);
      expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width);
    }
    if (isPhone) expect(date.bottom).toBeLessThanOrEqual(first.y);
    else expect(Math.abs(middle(date) - middle(first))).toBeLessThan(2);
  }
  const favourite = dialog.getByRole("button", { name: "Add to favourites" });
  await checkLine(favourite);
  await favourite.click();
  await checkLine(
    dialog.getByRole("button", { name: "Remove from favourites" }),
  );

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  // The window disappears before the browser goes back. That would close the next window.
  await expect(page).not.toHaveURL(/concert=/);
  await cards.nth(1).dispatchEvent("click");
  await expect(youtube).toBeVisible();
  await expect(website).toHaveCount(0);
});

test("closing the concert window returns to the same place", async ({
  page,
}) => {
  const dialog = await openConcert(page);
  const position = await scrollPosition(page);
  await expect(page).toHaveURL(/concert=/);

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).not.toHaveURL(/concert=/);

  await page.goForward();
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => scrollPosition(page)).toBeCloseTo(position, -1);
});

test("closing after two similar concerts returns to the grid", async ({
  page,
}) => {
  await page.goto("/?genre=rock");
  await waitForReact(page);
  const grid = page.url();
  const dialog = await openConcert(page);
  const ids = [await shownId(dialog)];
  for (const index of [0, 1]) {
    await dialog
      .getByRole("listitem")
      .getByRole("link")
      .nth(index)
      .dispatchEvent("click");
    await expect.poll(() => shownId(dialog)).not.toBe(ids.at(-1));
    ids.push(await shownId(dialog));
  }

  await page.goBack();
  await expect.poll(() => shownId(dialog)).toBe(ids[1]);
  await page.goForward();
  await expect.poll(() => shownId(dialog)).toBe(ids[2]);

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(grid);

  // The three concerts are after the grid in the history, not before it.
  await page.goForward();
  await expect.poll(() => shownId(dialog)).toBe(ids[0]);
});

test("the filters window fills the screen and scrolls to the end", async ({
  page,
}) => {
  test.skip(isLarge(page), "Large screens show a panel");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Filters" });
  expect((await boxOf(dialog)).height).toBeCloseTo(await windowHeight(page), 0);

  const show = dialog.getByRole("button", { name: /^Show/ });
  await expect(show).toBeInViewport({ ratio: 1 });

  await scrollArea(dialog).evaluate((area) =>
    area.scrollTo(0, area.scrollHeight),
  );
  await expect(dialog.getByRole("link", { name: "Privacy" })).toBeInViewport();
  await show.click();
  await expect(dialog).toHaveCount(0);
});
