import { describe, expect, test } from "vitest";

import {
  browse,
  type Concert,
  countTags,
  EMPTY_VIEW,
  hasFilters,
  parseView,
  toggleTag,
  type View,
  viewUrl,
  yearsOf,
} from "./browse";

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

/** The ids of the results, in order. */
function find(concerts: Concert[], view: Partial<View>) {
  return browse(concerts, { ...EMPTY_VIEW, ...view }).concerts.map(
    ({ id }) => id,
  );
}

describe("tags", () => {
  const concerts = [
    concert("a", { tags: ["jazz", "latin", "electric-guitar"] }),
    concert("b", { tags: ["jazz", "guitar-family"] }),
    concert("c", { tags: ["latin", "choir"] }),
    concert("d", { tags: ["vocals", "backing-vocals"] }),
  ];

  test("a concert must have all tags", () => {
    expect(find(concerts, { tags: ["jazz"] })).toEqual(["a", "b"]);
    expect(find(concerts, { tags: ["jazz", "latin"] })).toEqual(["a"]);
  });

  test("a broad instrument includes its specific ones, but not the reverse", () => {
    expect(find(concerts, { tags: ["guitar-family"] })).toEqual(["a", "b"]);
    expect(find(concerts, { tags: ["electric-guitar"] })).toEqual(["a"]);
  });

  test("a choir is not a lead singer", () => {
    expect(find(concerts, { tags: ["vocals"] })).toEqual(["d"]);
    expect(find(concerts, { tags: ["choir"] })).toEqual(["c"]);
  });

  test("the number beside a tag is the result after adding it", () => {
    const { tagCounts } = browse(concerts, { ...EMPTY_VIEW, tags: ["jazz"] });
    expect(Object.fromEntries(tagCounts)).toEqual({
      jazz: 2,
      latin: 1,
      "guitar-family": 2,
      "electric-guitar": 1,
    });
  });

  test("a concert counts once for a broad tag", () => {
    const counts = countTags([
      concert("a", { tags: ["keys", "piano", "organ"] }),
    ]);
    expect(counts.get("keys")).toBe(1);
  });
});

test("the years include both ends", () => {
  const concerts = [
    concert("a", { date: "2015-12-31" }),
    concert("b", { date: "2016-01-01" }),
    concert("c", { date: "2018-12-31" }),
  ];
  expect(yearsOf(concerts)).toEqual([2015, 2016, 2017, 2018]);
  expect(yearsOf([])).toEqual([]);
  expect(find(concerts, { from: 2016 })).toEqual(["c", "b"]);
  expect(find(concerts, { to: 2016 })).toEqual(["b", "a"]);
  expect(find(concerts, { from: 2016, to: 2016 })).toEqual(["b"]);
});

test("the number beside a size ignores the selected size", () => {
  const concerts = [
    concert("a", { groupSize: "solo", tags: ["jazz"] }),
    concert("b", { groupSize: "duo", tags: ["jazz"] }),
    concert("c", { groupSize: "unknown", tags: ["jazz"] }),
    concert("d", { groupSize: "duo" }),
  ];
  const result = browse(concerts, {
    ...EMPTY_VIEW,
    tags: ["jazz"],
    size: "solo",
  });
  expect(result.concerts.map(({ id }) => id)).toEqual(["a"]);
  expect(result.sizeCounts.get("solo")).toBe(1);
  expect(result.sizeCounts.get("duo")).toBe(1);
  expect(result.tagCounts.get("jazz")).toBe(1);
  expect(find(concerts, { tags: ["jazz"] })).toEqual(["a", "b", "c"]);
});

test("search finds words in any order, without accents or capitals", () => {
  const concerts = [
    concert("a", { artistName: "Natalia Lafourcade" }),
    concert("b", { artistName: "Beyoncé" }),
    concert("c", { artistName: null, title: "A Family Hour" }),
  ];
  expect(find(concerts, { search: "LAFOURCADE natalia " })).toEqual(["a"]);
  expect(find(concerts, { search: "beyonce" })).toEqual(["b"]);
  expect(find(concerts, { search: "béyonce" })).toEqual(["b"]);
  expect(find(concerts, { search: "family" })).toEqual(["c"]);
  expect(find(concerts, { search: "natalia beyonce" })).toEqual([]);
  expect(find(concerts, { search: "  " })).toEqual(["a", "b", "c"]);
});

test("sorts, and the id decides between equal values", () => {
  const concerts = [
    concert("b", { date: "2020-01-01", viewCount: 5, duration: 10 }),
    concert("a", { date: "2020-01-01", viewCount: 5, duration: 30 }),
    concert("c", { date: "2021-01-01", viewCount: 9, duration: 20 }),
  ];
  expect(find(concerts, { sort: "newest" })).toEqual(["c", "a", "b"]);
  expect(find(concerts, { sort: "oldest" })).toEqual(["a", "b", "c"]);
  expect(find(concerts, { sort: "views" })).toEqual(["c", "a", "b"]);
  expect(find(concerts, { sort: "least-viewed" })).toEqual(["a", "b", "c"]);
  expect(find(concerts, { sort: "longest" })).toEqual(["a", "c", "b"]);
});

describe("favourites", () => {
  const concerts = [
    concert("a", { tags: ["jazz"] }),
    concert("b", { tags: ["jazz"] }),
    concert("c", { tags: ["latin"] }),
  ];
  const shared = { ids: ["a", "c", "not-on-site"], count: 3 };

  test("shows only the favourites, together with other filters", () => {
    const view = { ...EMPTY_VIEW, favourites: true };
    const result = browse(concerts, view, ["c", "a"]);
    expect(result.concerts.map(({ id }) => id)).toEqual(["a", "c"]);
    expect(Object.fromEntries(result.tagCounts)).toEqual({ jazz: 1, latin: 1 });
    expect(
      browse(concerts, { ...view, tags: ["jazz"] }, ["c", "a"]).concerts,
    ).toHaveLength(1);
    expect(browse(concerts, view).concerts).toEqual([]);
  });

  test("changes nothing if the visitor does not ask for favourites", () => {
    expect(browse(concerts, EMPTY_VIEW, ["a"]).concerts).toHaveLength(3);
  });

  test("shows the concerts from a link before the favourites", () => {
    expect(find(concerts, { shared, favourites: true })).toEqual(["a", "c"]);
  });
});

describe("URL", () => {
  const years = [2015, 2016, 2017];
  const parse = (query: string) => parseView(new URLSearchParams(query), years);

  test("keeps the whole view", () => {
    const view: View = {
      tags: ["jazz", "latin", "calm", "cello"],
      from: 2015,
      to: 2017,
      size: "duo",
      search: "R&B, señor ",
      sort: "views",
      concert: "-WJYjDu_33Y",
      favourites: true,
      shared: null,
    };
    const url = viewUrl(view);
    expect(url).toBe(
      "/?genre=jazz,latin&vibe=calm&instrument=cello&from=2015&to=2017&size=duo&q=R%26B%2C%20se%C3%B1or%20&sort=views&favourites=1&concert=-WJYjDu_33Y",
    );
    expect(parse(url.slice(1))).toEqual(view);
  });

  test("keeps the list from a link", () => {
    const view: View = {
      ...EMPTY_VIEW,
      tags: ["jazz"],
      shared: { ids: ["-WJYjDu_33Y"], count: 2 },
    };
    const url = viewUrl(view);
    expect(url).toBe("/?genre=jazz#favourites=2:-WJYjDu_33Y");
    const { searchParams, hash } = new URL(url, "http://localhost");
    expect(parseView(searchParams, years, hash)).toEqual(view);
  });

  test("keeps the sort by least viewed", () => {
    expect(parse("sort=least-viewed").sort).toBe("least-viewed");
    expect(viewUrl({ ...EMPTY_VIEW, sort: "least-viewed" })).toBe(
      "/?sort=least-viewed",
    );
  });

  test("leaves out the defaults", () => {
    expect(viewUrl(EMPTY_VIEW)).toBe("/");
    expect(viewUrl({ ...EMPTY_VIEW, search: " " })).toBe("/");
    expect(parse("")).toEqual(EMPTY_VIEW);
  });

  test("ignores unknown values", () => {
    expect(
      parse(
        "genre=polka,cello&vibe=jazz,sleepy&instrument=calm&from=1999&to=x&size=unknown&sort=best",
      ),
    ).toEqual(EMPTY_VIEW);
    expect(parse("genre=polka,jazz,jazz").tags).toEqual(["jazz"]);
  });

  test("ignores years in the wrong order", () => {
    expect(parse("from=2017&to=2015")).toEqual(EMPTY_VIEW);
    expect(parse("from=2016&to=2016")).toMatchObject({ from: 2016, to: 2016 });
  });
});

test("sort and the open concert are not filters", () => {
  expect(hasFilters({ ...EMPTY_VIEW, sort: "views", concert: "a" })).toBe(
    false,
  );
  expect(hasFilters({ ...EMPTY_VIEW, search: " " })).toBe(false);
  expect(hasFilters({ ...EMPTY_VIEW, search: "a" })).toBe(true);
  expect(hasFilters({ ...EMPTY_VIEW, to: 2016 })).toBe(true);
  expect(hasFilters({ ...EMPTY_VIEW, favourites: true })).toBe(true);
  expect(hasFilters({ ...EMPTY_VIEW, shared: { ids: [], count: 1 } })).toBe(
    true,
  );
});

test("toggles a tag", () => {
  expect(toggleTag(["jazz"], "latin")).toEqual(["jazz", "latin"]);
  expect(toggleTag(["jazz", "latin"], "jazz")).toEqual(["latin"]);
});
