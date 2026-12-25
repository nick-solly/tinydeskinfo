import { expect, test } from "vitest";

import { findTag, TAGS } from "./vocabulary";

test("every id is unique and fits the database column", () => {
  expect(new Set(TAGS.map((tag) => tag.id)).size).toBe(TAGS.length);
  for (const { id } of TAGS) expect(id).toMatch(/^[a-z][a-z-]{1,38}[a-z]$/);
});

test("a specific tag points to its broad tag", () => {
  expect(findTag("cumbia")).toEqual({
    id: "cumbia",
    label: "Cumbia",
    facet: "genre",
    broad: "latin",
  });
  expect(findTag("banjo")?.broad).toBe("guitar-family");
  expect(findTag("r-and-b")?.broad).toBe("r-and-b-and-soul");
});

test("every broad tag points to itself", () => {
  for (const { broad } of TAGS) expect(findTag(broad)?.broad).toBe(broad);
});

test("an unknown id has no tag", () => {
  expect(findTag("kazoo")).toBeUndefined();
});
