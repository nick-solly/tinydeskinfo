import { expect, test } from "vitest";

import { type Concert } from "./browse";
import { similarConcerts, suggestConcerts } from "./similar";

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

test("a shared vibe decides between two concerts that are otherwise equal", () => {
  const result = similar(
    concert("open", { tags: ["jazz", "calm"] }),
    concert("a-energetic", { tags: ["jazz", "energetic"] }),
    concert("z-calm", { tags: ["jazz", "calm"] }),
    concert("other", { tags: ["rock"] }),
  );
  expect(result).toEqual(["z-calm", "a-energetic"]);
});

test("a rare vibe counts more than a common one", () => {
  const result = similar(
    concert("open", { tags: ["tender", "calm"] }),
    concert("a-common", { tags: ["tender"] }),
    concert("z-rare", { tags: ["calm"] }),
    concert("other-1", { tags: ["tender"] }),
    concert("other-2", { tags: ["rock"] }),
  );
  expect(result[0]).toBe("z-rare");
});

test("a vibe does not count more than an equally rare genre", () => {
  const result = similar(
    concert("open", { tags: ["jazz", "calm"] }),
    concert("a-vibe", { tags: ["calm"] }),
    concert("z-genre", { tags: ["jazz"] }),
    concert("other", { tags: ["rock"] }),
  );
  expect(result).toEqual(["z-genre", "a-vibe"]);
});

test("an instrument counts more than an equally rare vibe", () => {
  const result = similar(
    concert("open", { tags: ["brass", "calm"] }),
    concert("a-vibe", { tags: ["calm"] }),
    concert("z-instrument", { tags: ["brass"] }),
    concert("other", { tags: ["rock"] }),
  );
  expect(result).toEqual(["z-instrument", "a-vibe"]);
});

test("a concert without a vibe still has similar concerts", () => {
  const result = similar(
    concert("open", { tags: ["jazz"] }),
    concert("a-calm", { tags: ["jazz", "calm"] }),
    concert("z-no-vibe", { tags: ["jazz"] }),
    concert("other", { tags: ["rock"] }),
  );
  expect(result).toEqual(["z-no-vibe", "a-calm"]);
});

/** The ids of the suggestions, each with the id of the favourite that it is like. */
function suggested(favourites: string[], concerts: Concert[]) {
  return suggestConcerts(concerts, favourites).map(
    ({ concert, like }) => `${concert.id} like ${like.id}`,
  );
}

const several = (count: number, name: string, tags: string[]) =>
  Array.from({ length: count }, (_, index) =>
    concert(`${name}-${index}`, { tags }),
  );

test("a small part of the favourites also gets a suggestion", () => {
  const jazz = several(8, "jazz-favourite", ["jazz"]);
  const country = several(2, "country-favourite", ["country"]);
  const result = suggested(
    [...jazz, ...country].map(({ id }) => id),
    [
      ...jazz,
      ...country,
      ...several(10, "new-jazz", ["jazz"]),
      ...several(10, "new-country", ["country"]),
      ...several(10, "new-rock", ["rock"]),
    ],
  );
  expect(result).toHaveLength(6);
  expect(result.filter((text) => text.startsWith("new-jazz-"))).toHaveLength(5);
  expect(result.filter((text) => text.startsWith("new-country-"))).toHaveLength(
    1,
  );
  expect(result[2]).toMatch(/^new-country-/);
});

test("a vibe that several favourites share decides between equal suggestions", () => {
  const folk = several(3, "favourite", ["folk-and-americana", "calm"]);
  const result = suggested(
    folk.map(({ id }) => id),
    [
      ...folk,
      concert("a-energetic", { tags: ["folk-and-americana", "energetic"] }),
      concert("z-calm", { tags: ["folk-and-americana", "calm"] }),
      concert("other", { tags: ["rock"] }),
    ],
  );
  expect(result).toEqual([
    "z-calm like favourite-0",
    "a-energetic like favourite-0",
  ]);
});

test("one strong similarity counts more than several weak ones", () => {
  const concerts = [
    concert("jazz", { tags: ["jazz"] }),
    concert("country", { tags: ["country"] }),
    concert("mix", { tags: ["jazz", "country", "rock"] }),
    concert("new-jazz", { tags: ["jazz"] }),
    concert("rock-1", { tags: ["rock"] }),
    concert("rock-2", { tags: ["rock"] }),
  ];
  expect(suggested(["jazz", "country"], concerts)).toEqual([
    "new-jazz like jazz",
    "mix like country",
  ]);
});

test("a suggestion names the most similar favourite, or the first if equal", () => {
  const concerts = [
    concert("violin", { tags: ["violin"] }),
    concert("jazz-1", { tags: ["jazz"] }),
    concert("jazz-2", { tags: ["jazz"] }),
    concert("new-cello", { tags: ["cello"] }),
    concert("new-jazz", { tags: ["jazz"] }),
    concert("other", { tags: ["rock"] }),
  ];
  const result = suggested(["jazz-2", "violin", "jazz-1"], concerts);
  expect(result).toEqual(["new-jazz like jazz-2", "new-cello like violin"]);
});

test("a suggestion does not name an earlier favourite that is less similar", () => {
  const concerts = [
    concert("drums", { tags: ["drums"] }),
    concert("jazz-drums", { tags: ["jazz", "drums"] }),
    concert("new", { tags: ["jazz", "drums"] }),
    concert("other", { tags: ["rock"] }),
  ];
  expect(suggested(["drums", "jazz-drums"], concerts)).toEqual([
    "new like jazz-drums",
  ]);
});

test("equal suggestions: the size and the date of the favourite that they are like", () => {
  const duo = { tags: ["jazz"], groupSize: "duo" as const };
  const result = suggested(
    ["rock", "jazz"],
    [
      concert("rock", { tags: ["rock"], date: "2010-01-01" }),
      concert("jazz", duo),
      concert("other-size", { tags: ["jazz"], groupSize: "solo" }),
      concert("far", { ...duo, date: "2010-01-01" }),
      concert("near-b", { ...duo, date: "2020-02-01" }),
      concert("near-a", { ...duo, date: "2019-12-01" }),
    ],
  );
  expect(result).toEqual([
    "near-a like jazz",
    "near-b like jazz",
    "far like jazz",
    "other-size like jazz",
  ]);
});

test("ignores favourites that are not on the site", () => {
  const concerts = [
    concert("jazz", { tags: ["jazz"] }),
    concert("new", { tags: ["jazz"] }),
    concert("other", { tags: ["rock"] }),
  ];
  expect(suggested(["gone", "jazz"], concerts)).toEqual(["new like jazz"]);
  expect(suggested(["gone"], concerts)).toEqual([]);
  expect(suggested([], concerts)).toEqual([]);
});
