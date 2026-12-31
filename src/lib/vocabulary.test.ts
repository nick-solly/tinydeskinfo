import { expect, test } from "vitest";

import { findTag, TAGS } from "./vocabulary";

test("every id is unique and fits the database column", () => {
  expect(new Set(TAGS.map((tag) => tag.id)).size).toBe(TAGS.length);
  for (const { id } of TAGS) expect(id).toMatch(/^[a-z][a-z-]{1,38}[a-z]$/);
});

test("a specific tag points to its broad tag", () => {
  expect(findTag("banjo")).toEqual({
    id: "banjo",
    label: "Banjo",
    facet: "instrument",
    broad: "guitar-family",
  });
});

test("genres have one level", () => {
  const genres = TAGS.filter((tag) => tag.facet === "genre");
  expect(genres).toHaveLength(17);
  for (const { id, broad, includes } of genres) {
    expect(broad).toBe(id);
    expect(includes).toBeTruthy();
  }
  expect(findTag("r-and-b-and-soul")?.label).toBe("R&B and soul");
  expect(findTag("cumbia")).toBeUndefined();
});

test("every broad tag points to itself", () => {
  for (const { broad } of TAGS) expect(findTag(broad)?.broad).toBe(broad);
});

test("an unknown id has no tag", () => {
  expect(findTag("kazoo")).toBeUndefined();
});
