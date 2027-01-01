import { expect, test } from "vitest";

import { type Concert } from "./browse";
import { similarConcerts } from "./similar";

function concert(id: string, values: Partial<Concert> = {}): Concert {
  return {
    id,
    title: `${id}: Tiny Desk Concert`,
    artistName: id,
    viewCount: 0,
    duration: 0,
    date: "2020-01-01",
    groupSize: "small",
    instrumentsComplete: true,
    website: null,
    tags: [],
    ...values,
  };
}

/** The ids of the concerts that are similar to the first one, in order. */
function similar(open: Concert, ...others: Concert[]) {
  return similarConcerts([open, ...others], open).map(({ id }) => id);
}

test("a rare tag counts more than a common one", () => {
  const result = similar(
    concert("open", { tags: ["drums", "brass"] }),
    concert("common", { tags: ["drums"] }),
    concert("rare", { tags: ["brass"] }),
    concert("other-1", { tags: ["drums"] }),
    concert("other-2", { tags: ["drums"] }),
    concert("other-3", { tags: ["rock"] }),
  );
  expect(result[0]).toBe("rare");
});

test("a genre counts more than an equally rare instrument", () => {
  const result = similar(
    concert("open", { tags: ["jazz", "brass"] }),
    concert("a-instrument", { tags: ["brass"] }),
    concert("z-genre", { tags: ["jazz"] }),
    concert("other", { tags: ["rock"] }),
  );
  expect(result).toEqual(["z-genre", "a-instrument"]);
});

test("two instruments of one family match a little", () => {
  const result = similar(
    concert("open", { tags: ["violin"] }),
    concert("a-cello", { tags: ["cello"] }),
    concert("z-violin", { tags: ["violin"] }),
    concert("drums", { tags: ["drums"] }),
  );
  expect(result).toEqual(["z-violin", "a-cello"]);
});

test("equal scores: first the group size, then the closest date, then the id", () => {
  const duo = { tags: ["jazz"], groupSize: "duo" as const };
  const result = similar(
    concert("open", duo),
    concert("other-size", { tags: ["jazz"], groupSize: "solo" }),
    concert("far", { ...duo, date: "2010-01-01" }),
    // Both are 31 days away.
    concert("near-b", { ...duo, date: "2020-02-01" }),
    concert("near-a", { ...duo, date: "2019-12-01" }),
    concert("other", { tags: ["rock"] }),
  );
  expect(result).toEqual(["near-a", "near-b", "far", "other-size"]);
});

test("works for a concert without a genre", () => {
  const result = similar(
    concert("open", { tags: ["drums"] }),
    concert("drums-and-jazz", { tags: ["drums", "jazz"] }),
    concert("other", { tags: ["rock"] }),
  );
  expect(result).toEqual(["drums-and-jazz"]);
});

test("returns at most six, and never the open concert", () => {
  const jazz = ["a", "b", "c", "d", "e", "f", "g", "h"].map((id) =>
    concert(id, { tags: ["jazz"] }),
  );
  const result = similar(
    concert("open", { tags: ["jazz"] }),
    ...jazz,
    concert("other", { tags: ["rock"] }),
  );
  expect(result).toEqual(["a", "b", "c", "d", "e", "f"]);
});

test("returns nothing if no tag says anything", () => {
  expect(
    similar(
      concert("open", { tags: ["jazz"] }),
      concert("other", { tags: ["rock"] }),
    ),
  ).toEqual([]);
  // A tag that every concert has gives no points.
  expect(
    similar(
      concert("open", { tags: ["vocals"] }),
      concert("other", { tags: ["vocals"] }),
    ),
  ).toEqual([]);
  expect(similar(concert("open"), concert("other"))).toEqual([]);
});
