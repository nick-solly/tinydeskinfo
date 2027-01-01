import { expect, type Page } from "@playwright/test";

import { boxOf, test, waitForReact } from "./page";

const A = "sample-0001";
const B = "sample-0002";
const C = "sample-0003";

/** Without the suggestions, which are in a section. */
const GRID = "main li:not(section li)";

const card = (page: Page, id: string) =>
  page.locator(GRID).filter({ hasText: id.replace("sample-", "Sample ") });
const heart = (page: Page, id: string) =>
  card(page, id).getByRole("button", { name: /^Favourite:/ });
const favouritesButton = (page: Page) =>
  page.getByRole("button", { name: /^Favourites/ });
const cards = (page: Page) => page.locator(`${GRID} a`);
const suggestions = (page: Page) =>
  page.getByRole("region", { name: "More like your favourites" });
const suggested = (page: Page) => suggestions(page).getByRole("link");

const stored = (page: Page) =>
  page.evaluate(() => localStorage.getItem("favourites"));

/** Opens a page as a visitor who already has these favourites. */
async function openWith(page: Page, ids: string[], url = "/") {
  await page.evaluate(
    (text) => localStorage.setItem("favourites", text),
    JSON.stringify(ids),
  );
  await open(page, url);
}

async function open(page: Page, url: string) {
  // Otherwise a URL that differs only after "#" does not load the page again.
  await page.goto("about:blank");
  await page.goto(url);
}

test("a heart on a card saves the concert without opening it", async ({
  page,
}) => {
  await expect(heart(page, A)).toHaveAttribute("aria-pressed", "false");
  await heart(page, A).click();
  await expect(heart(page, A)).toHaveAttribute("aria-pressed", "true");
  await expect(favouritesButton(page)).toHaveText(/1$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL("/");

  await page.reload();
  await expect(heart(page, A)).toHaveAttribute("aria-pressed", "true");
  await expect(heart(page, B)).toHaveAttribute("aria-pressed", "false");
});

test("the heart is on the picture and large enough for a finger", async ({
  page,
}) => {
  const picture = await card(page, A).locator("img").boundingBox();
  const button = await heart(page, A).boundingBox();
  if (!picture || !button) throw new Error("The card is not rendered");
  expect(button.y).toBeGreaterThanOrEqual(picture.y);
  expect(button.x + button.width).toBeLessThanOrEqual(
    picture.x + picture.width,
  );
  expect(button.x).toBeGreaterThan(picture.x + picture.width / 2);
  // 44 px, with the area around the circle.
  await heart(page, A).click({ position: { x: -5, y: 37 } });
  await expect(heart(page, A)).toHaveAttribute("aria-pressed", "true");
});

test("the concert window saves and removes the concert", async ({ page }) => {
  await cards(page).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add to favourites" }).click();
  expect(await stored(page)).toBe(JSON.stringify([A]));

  const similar = dialog.getByRole("button", { name: /^Favourite:/ }).first();
  await similar.click();
  await expect(similar).toHaveAttribute("aria-pressed", "true");

  await dialog.getByRole("button", { name: "Remove from favourites" }).click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(heart(page, A)).toHaveAttribute("aria-pressed", "false");
  await expect(favouritesButton(page)).toHaveText(/1$/);
});

test("the favourites are a filter, and Back leaves them", async ({ page }) => {
  await openWith(page, [B, A, "not-on-site"]);
  await expect(favouritesButton(page)).toHaveText(/2$/);
  await favouritesButton(page).click();
  await expect(page).toHaveURL("/?favourites=1");
  await expect(cards(page)).toHaveCount(2);
  await expect(page.getByText("Saved only in this browser.")).toBeVisible();

  await page.getByLabel("Search artist or title").fill("0002");
  await expect(cards(page)).toHaveCount(1);
  await page.getByLabel("Search artist or title").fill("nothing");
  await expect(page.getByText("No concerts match")).toBeVisible();
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(cards(page)).toHaveCount(60);
  await expect(page).toHaveURL("/");

  await favouritesButton(page).click();
  await expect(cards(page)).toHaveCount(2);
  await page.goBack();
  await expect(cards(page)).toHaveCount(60);
});

test("a concert that is removed stays until the visitor leaves the favourites", async ({
  page,
}) => {
  await openWith(page, [A, B], "/?favourites=1");
  await expect(cards(page)).toHaveCount(2);
  await heart(page, A).click();
  await expect(heart(page, A)).toHaveAttribute("aria-pressed", "false");
  await expect(favouritesButton(page)).toHaveText(/1$/);
  await expect(cards(page)).toHaveCount(2);

  await favouritesButton(page).click();
  await expect(cards(page)).toHaveCount(60);
  await favouritesButton(page).click();
  await expect(cards(page)).toHaveCount(1);
});

test("a concert that is removed has a faded picture, only in the favourites", async ({
  page,
}) => {
  const picture = (id: string) => card(page, id).locator("img");
  await openWith(page, [A, B], "/?favourites=1");
  await expect(picture(A)).toHaveCSS("opacity", "1");

  await heart(page, A).click();
  await expect(picture(A)).toHaveCSS("opacity", "0.4");
  await expect(picture(B)).toHaveCSS("opacity", "1");

  await heart(page, A).click();
  await expect(picture(A)).toHaveCSS("opacity", "1");

  // All concerts, and a list from a link, also show concerts that are not favourites.
  await heart(page, A).click();
  await favouritesButton(page).click();
  await expect(heart(page, A)).toHaveAttribute("aria-pressed", "false");
  await expect(picture(A)).toHaveCSS("opacity", "1");
  await open(page, `/?favourites=1#favourites=1:${A}`);
  await expect(heart(page, A)).toHaveAttribute("aria-pressed", "false");
  await expect(picture(A)).toHaveCSS("opacity", "1");
});

test("without favourites, the page says how to add one", async ({ page }) => {
  await favouritesButton(page).click();
  await expect(page.getByText("No favourites yet.")).toBeVisible();
  await expect(page.getByText("No concerts match")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Copy link/ })).toHaveCount(0);
});

test("the copied link adds the concerts in another browser", async ({
  page,
}) => {
  await openWith(page, [B, A], "/?favourites=1&q=0001");
  await expect(cards(page)).toHaveCount(1);
  // The browsers in the tests do not all allow a test to read the clipboard.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          document.title = text;
        },
      },
    });
  });
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
  const link = await page.title();
  expect(new URL(link).hash).toBe(`#favourites=2:${B},${A}`);

  await openWith(page, [C, A], link);
  await expect(page.getByText("2 concerts from a link")).toBeVisible();
  await expect(cards(page)).toHaveCount(2);
  expect(await stored(page)).toBe(JSON.stringify([C, A]));

  await page.getByRole("button", { name: "Add to my favourites" }).click();
  await expect(page).toHaveURL("/?favourites=1");
  await expect(cards(page)).toHaveCount(3);
  expect(await stored(page)).toBe(JSON.stringify([C, A, B]));
});

test("the page shows the link if the browser refuses to copy", async ({
  page,
}) => {
  await openWith(page, [A], "/?favourites=1");
  await expect(cards(page)).toHaveCount(1);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByLabel("Copy this link:")).toHaveValue(
    new RegExp(`/#favourites=1:${A}$`),
  );
});

test("the concerts from a link stay while the visitor filters", async ({
  page,
}) => {
  // The site is already open, so the browser does not load the page again.
  await page.evaluate((hash) => {
    window.location.hash = hash;
  }, `#favourites=3:${A},${B},${C}`);
  await expect(cards(page)).toHaveCount(3);

  await page.getByLabel("Sort").selectOption("oldest");
  await expect(cards(page).first()).toContainText("Sample 0003");
  await expect(cards(page)).toHaveCount(3);

  await cards(page).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  // The window disappears before the browser goes back. A reload before that would open it again.
  await expect(page).not.toHaveURL(/concert=/);
  await expect(cards(page)).toHaveCount(3);

  await page.reload();
  await waitForReact(page);
  await expect(cards(page)).toHaveCount(3);
  await page.getByRole("button", { name: "Show all concerts" }).click();
  await expect(cards(page)).toHaveCount(60);
  await page.goBack();
  await expect(cards(page)).toHaveCount(3);

  await favouritesButton(page).click();
  await expect(page).toHaveURL("/?sort=oldest&favourites=1");
  await expect(page.getByText("No favourites yet.")).toBeVisible();
});

test("a link that was cut says so", async ({ page }) => {
  await open(page, `/#favourites=4:${A},${B},not-on-site,samp`);
  await expect(
    page.getByText("This link is incomplete. It has 3 of 4 concerts."),
  ).toBeVisible();
  await expect(
    page.getByText("2 of 3 concerts are on this site now."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Add to my favourites" }).click();
  await expect(page).toHaveURL("/?favourites=1");
  expect(await stored(page)).toBe(JSON.stringify([A, B, "not-on-site"]));

  await open(page, `/#favourites=1:${A}`);
  await expect(
    page.getByText("All of these are already in your favourites."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add to my favourites" }),
  ).toHaveCount(0);
});

test("a link with 1,860 concerts works", async ({ page }) => {
  const ids = Array.from({ length: 1860 }, (_, index) =>
    index < 120
      ? `sample-${String(index + 1).padStart(4, "0")}`
      : `long-${String(index).padStart(6, "0")}`,
  );
  await open(page, `/#favourites=1860:${ids.join(",")}`);
  await expect(page.getByText("1,860 concerts from a link")).toBeVisible();
  await page.getByRole("button", { name: "Add to my favourites" }).click();
  await expect(favouritesButton(page)).toHaveText(/120$/);
  expect(await stored(page)).toBe(JSON.stringify(ids));
});

test("two tabs keep the same list", async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto("/");
  await waitForReact(other);
  await heart(page, A).click();
  await expect(heart(other, A)).toHaveAttribute("aria-pressed", "true");
  await heart(other, B).click();
  await expect(favouritesButton(page)).toHaveText(/2$/);
  expect(await stored(page)).toBe(JSON.stringify([A, B]));
});

const blockStorage = (page: Page) =>
  page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Blocked", "SecurityError");
      },
    });
  });

test("without storage, the hearts are hidden and a link still works", async ({
  page,
}) => {
  await blockStorage(page);
  await open(page, `/#favourites=2:${A},${B}`);
  await expect(cards(page)).toHaveCount(2);
  await expect(heart(page, A)).toHaveCount(0);
  await expect(favouritesButton(page)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Add to my favourites" }),
  ).toHaveCount(0);
});

test("without storage, there are no suggestions", async ({ page }) => {
  await blockStorage(page);
  await open(page, "/?favourites=1");
  await expect(
    page.getByText("Your browser does not allow this site to save favourites."),
  ).toBeVisible();
  await expect(suggestions(page)).toHaveCount(0);
});

test("suggestions are above the favourites, and a filter hides them", async ({
  page,
}) => {
  await openWith(page, [A, B]);
  await expect(favouritesButton(page)).toHaveText(/2$/);
  await expect(suggestions(page)).toHaveCount(0);

  await favouritesButton(page).click();
  await expect(suggested(page)).toHaveCount(6);
  await expect(suggested(page).first()).toContainText(/Like .*Sample 000[12]/);
  const panel = await boxOf(suggestions(page));
  const firstCard = await boxOf(cards(page).first());
  expect(panel.bottom).toBeLessThan(firstCard.y);
  const before = await suggested(page).allTextContents();

  await page.getByLabel("Sort").selectOption("oldest");
  await expect(cards(page).first()).toContainText("Sample 0002");
  expect(await suggested(page).allTextContents()).toEqual(before);

  // A favourite from the panel would leave it if the suggestions were calculated again.
  const saved = suggestions(page)
    .getByRole("button", { name: /^Favourite:/ })
    .first();
  await saved.click();
  await expect(saved).toHaveAttribute("aria-pressed", "true");

  const search = page.getByLabel("Search artist or title");
  await search.fill("0001");
  await expect(suggestions(page)).toHaveCount(0);
  await search.fill("");
  await expect(suggested(page)).toHaveCount(6);
  expect(await suggested(page).allTextContents()).toEqual(before);
  // It is a rock concert, and the next step counts the rock favourites.
  await saved.click();
  await expect(saved).toHaveAttribute("aria-pressed", "false");

  await page.goto("/?favourites=1&genre=rock");
  await expect(cards(page)).toHaveCount(1);
  await expect(suggestions(page)).toHaveCount(0);
});

test("suggestions appear with the first favourite", async ({
  page,
  context,
}) => {
  await open(page, "/?favourites=1");
  await expect(page.getByText("No favourites yet.")).toBeVisible();
  await expect(suggestions(page)).toHaveCount(0);

  const other = await context.newPage();
  await other.goto("/");
  await waitForReact(other);
  await heart(other, A).click();
  await expect(suggested(page)).toHaveCount(6);
  const before = await suggested(page).allTextContents();

  await heart(other, B).click();
  await expect(favouritesButton(page)).toHaveText(/2$/);
  expect(await suggested(page).allTextContents()).toEqual(before);
});

test("the suggestions stay until the visitor opens the favourites again", async ({
  page,
}) => {
  await openWith(page, [A, B], "/?favourites=1");
  await expect(suggested(page)).toHaveCount(6);
  const before = await suggested(page).allTextContents();

  const saved = suggestions(page)
    .getByRole("button", { name: /^Favourite:/ })
    .first();
  await saved.click();
  await expect(saved).toHaveAttribute("aria-pressed", "true");
  await expect(favouritesButton(page)).toHaveText(/3$/);
  await expect(cards(page)).toHaveCount(3);
  await heart(page, A).click();
  await expect(favouritesButton(page)).toHaveText(/2$/);
  expect(await suggested(page).allTextContents()).toEqual(before);

  const href = await suggested(page).first().getAttribute("href");
  await favouritesButton(page).click();
  await expect(suggestions(page)).toHaveCount(0);
  await favouritesButton(page).click();
  await expect(suggested(page)).toHaveCount(6);
  await expect(suggestions(page).locator(`a[href="${href}"]`)).toHaveCount(0);
});

test("a suggestion opens, and closing returns to the favourites", async ({
  page,
}) => {
  await openWith(page, [A, B], "/?favourites=1");
  await expect(suggested(page)).toHaveCount(6);
  await suggested(page).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL("/?favourites=1");
  await expect(suggested(page)).toHaveCount(6);
  await page.goForward();
  await expect(dialog).toBeVisible();
});

test("the suggestions are one line, and the page does not scroll sideways", async ({
  page,
}) => {
  await openWith(page, [A, B], "/?favourites=1");
  await expect(suggested(page)).toHaveCount(6);
  const last = suggested(page).last();
  // In one step, so that a font that loads late cannot move the cards between two reads.
  const boxes = await page.evaluate((grid) => {
    const links = [...document.querySelectorAll("main section li a")];
    const box = (link?: Element | null) => {
      if (!link) throw new Error("A card is not rendered");
      const { y, width } = link.getBoundingClientRect();
      return { y, width };
    };
    return {
      first: box(links.at(0)),
      last: box(links.at(-1)),
      card: box(document.querySelector(`${grid} a`)),
    };
  }, GRID);
  expect(boxes.last.y).toBeCloseTo(boxes.first.y, 0);
  expect(boxes.first.width).toBeLessThan(boxes.card.width);
  await expect(suggestions(page).getByRole("list")).toHaveCSS(
    "overflow-x",
    "auto",
  );

  const width = await page.evaluate(() => document.body.clientWidth);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(width + 1);

  await last.focus();
  await expect
    .poll(async () => {
      const box = await boxOf(last);
      return box.x + box.width;
    })
    .toBeLessThanOrEqual(width);
});

test("a part of the next suggestion shows that the row scrolls", async ({
  page,
}) => {
  await openWith(page, [A, B], "/?favourites=1");
  await expect(suggested(page)).toHaveCount(6);
  const row = await suggestions(page)
    .getByRole("list")
    .evaluate((list) => {
      const edges = (element: Element) => {
        const { left, right } = element.getBoundingClientRect();
        return { left, right };
      };
      return {
        clientWidth: list.clientWidth,
        scrollWidth: list.scrollWidth,
        ...edges(list),
        cards: [...list.querySelectorAll("li")].map(edges),
      };
    });

  // On a phone, six cards never fit.
  if ((page.viewportSize()?.width ?? 0) < 640) {
    expect(row.scrollWidth).toBeGreaterThan(row.clientWidth + 1);
  }
  if (row.scrollWidth <= row.clientWidth + 1) {
    expect(row.cards.at(-1)?.right).toBeLessThanOrEqual(row.right);
    return;
  }
  const cut = row.cards.filter(
    ({ left, right }) => left <= row.right - 15 && right > row.right + 1,
  );
  expect(cut).toHaveLength(1);
});

test("the concerts from a link have no suggestions", async ({ page }) => {
  await openWith(page, [A], `/?favourites=1#favourites=2:${B},${C}`);
  await expect(page.getByText("2 concerts from a link")).toBeVisible();
  await expect(cards(page)).toHaveCount(2);
  await expect(suggestions(page)).toHaveCount(0);
});
