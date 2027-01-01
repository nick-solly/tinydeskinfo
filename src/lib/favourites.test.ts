import { describe, expect, test } from "vitest";

import {
  combineFavourites,
  parseFavourites,
  parseSharedHash,
  sharedHash,
  toggleFavourite,
} from "./favourites";

const A = "EZdiVGwQECI";
const B = "-WJYjDu_33Y";
const C = "PBksI8zbhrg";

describe("stored favourites", () => {
  test("keeps the order", () => {
    expect(parseFavourites(JSON.stringify([B, A]))).toEqual([B, A]);
  });

  test.each([null, "", "{", "null", '"text"', '{"a":1}'])(
    "%j is an empty list",
    (stored) => {
      expect(parseFavourites(stored)).toEqual([]);
    },
  );

  test("ignores duplicates and values that are not an id", () => {
    expect(
      parseFavourites(JSON.stringify([A, 1, null, "short", A, `${B}x`, C])),
    ).toEqual([A, C]);
  });
});

test("toggles a favourite", () => {
  expect(toggleFavourite([A], B)).toEqual([A, B]);
  expect(toggleFavourite([A, B], A)).toEqual([B]);
});

test("combines two lists without removing or repeating a concert", () => {
  expect(combineFavourites([A, B], [C, A])).toEqual([A, B, C]);
});

describe("link", () => {
  test("keeps the list", () => {
    const list = { ids: [A, B], count: 2 };
    expect(sharedHash(list)).toBe(`#favourites=2:${A},${B}`);
    expect(parseSharedHash(sharedHash(list))).toEqual(list);
  });

  test("knows that it was cut", () => {
    expect(parseSharedHash(`#favourites=3:${A},${B},PBks`)).toEqual({
      ids: [A, B],
      count: 3,
    });
    expect(parseSharedHash("#favourites=3:")).toEqual({ ids: [], count: 3 });
  });

  test("reads encoded characters, also if the last one is cut", () => {
    expect(parseSharedHash(`#favourites=3%3A${A}%2c${B}%2`)).toEqual({
      ids: [A],
      count: 3,
    });
  });

  test("is not incomplete if the number is too low", () => {
    expect(parseSharedHash(`#favourites=1:${A},${B}`)?.count).toBe(2);
  });

  test.each(["", "#", "#top", "#favourites=", `#favourites=${A}`])(
    "%j has no list",
    (hash) => {
      expect(parseSharedHash(hash)).toBeNull();
    },
  );
});
