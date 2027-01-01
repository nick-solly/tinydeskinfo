import { parseSharedHash, type SharedList, sharedHash } from "~/lib/favourites";
import { findTag, type Tag, withBroadTags } from "~/lib/vocabulary";
import { type GroupSize } from "~/server/db/schema";

/** What the home page knows about each concert. The description loads later. */
export type Concert = {
  id: string;
  title: string;
  artistName: string | null;
  viewCount: number;
  /** In seconds. */
  duration: number;
  /** The concert date, or the upload date if it is not known. YYYY-MM-DD. */
  date: string;
  groupSize: GroupSize;
  instrumentsComplete: boolean;
  tags: string[];
  /** The address of the artist's own website, if we know one. */
  website: string | null;
};

export const SIZES = [
  { id: "solo", label: "Solo" },
  { id: "duo", label: "Duo" },
  { id: "small", label: "Small (3 to 5)" },
  { id: "large", label: "Large (6 or more)" },
] as const;
export type Size = (typeof SIZES)[number]["id"];

export const SORTS = [
  { id: "newest", label: "Newest" },
  { id: "oldest", label: "Oldest" },
  { id: "views", label: "Most viewed" },
  { id: "least-viewed", label: "Least viewed" },
  { id: "longest", label: "Longest" },
] as const;
export type Sort = (typeof SORTS)[number]["id"];

/** Everything that the URL stores. */
export type View = {
  /** Ids of genres, vibes and instruments. A concert must have all of them. */
  tags: string[];
  from: number | null;
  to: number | null;
  size: Size | null;
  search: string;
  sort: Sort;
  /** Id of the open concert. */
  concert: string | null;
  /** Shows only the favourites of this browser. */
  favourites: boolean;
  /** Shows only the concerts from a link. It wins over `favourites`. */
  shared: SharedList | null;
};

export const EMPTY_VIEW: View = {
  tags: [],
  from: null,
  to: null,
  size: null,
  search: "",
  sort: "newest",
  concert: null,
  favourites: false,
  shared: null,
};

/**
 * Ignores values that it does not know. `years` are the years that a visitor can choose. `hash` is the
 * part of the URL from "#".
 */
export function parseView(
  params: { get(name: string): string | null },
  years: number[],
  hash = "",
): View {
  const list = (name: string) => params.get(name)?.split(",") ?? [];
  const tags = [
    ...list("genre").filter((id) => findTag(id)?.facet === "genre"),
    ...list("vibe").filter((id) => findTag(id)?.facet === "vibe"),
    ...list("instrument").filter((id) => findTag(id)?.facet === "instrument"),
  ];
  const year = (name: string) =>
    years.find((value) => String(value) === params.get(name)) ?? null;
  const from = year("from");
  const to = year("to");
  const wrongOrder = from !== null && to !== null && from > to;

  return {
    tags: [...new Set(tags)],
    from: wrongOrder ? null : from,
    to: wrongOrder ? null : to,
    size: SIZES.find(({ id }) => id === params.get("size"))?.id ?? null,
    search: params.get("q") ?? "",
    sort: SORTS.find(({ id }) => id === params.get("sort"))?.id ?? "newest",
    concert: params.get("concert"),
    favourites: params.get("favourites") === "1",
    shared: parseSharedHash(hash),
  };
}

export function viewUrl(view: View): string {
  const ids = (facet: Tag["facet"]) =>
    view.tags.filter((id) => findTag(id)?.facet === facet).join(",");
  const values = {
    genre: ids("genre"),
    vibe: ids("vibe"),
    instrument: ids("instrument"),
    from: view.from,
    to: view.to,
    size: view.size,
    // Keeps a space at the end: the visitor may still be typing.
    q: view.search.trim() && encodeURIComponent(view.search),
    sort: view.sort === "newest" ? null : view.sort,
    favourites: view.favourites && "1",
    concert: view.concert && encodeURIComponent(view.concert),
  };
  // Not URLSearchParams, because it writes a comma as %2C.
  const query = Object.entries(values)
    .filter(([, value]) => value)
    .map(([name, value]) => `${name}=${value}`)
    .join("&");
  const hash = view.shared ? sharedHash(view.shared) : "";
  return `${query ? `/?${query}` : "/"}${hash}`;
}

export function hasFilters(view: View): boolean {
  return (
    view.tags.length > 0 ||
    view.from !== null ||
    view.to !== null ||
    view.size !== null ||
    view.search.trim() !== "" ||
    view.favourites ||
    view.shared !== null
  );
}

export function toggleTag(tags: string[], id: string): string[] {
  return tags.includes(id) ? tags.filter((tag) => tag !== id) : [...tags, id];
}

function yearOf(concert: Concert): number {
  return Number(concert.date.slice(0, 4));
}

/** Every year from the first to the last concert. */
export function yearsOf(concerts: Concert[]): number[] {
  const known = concerts.map(yearOf).sort((a, b) => a - b);
  const first = known[0];
  const last = known.at(-1);
  if (first === undefined || last === undefined) return [];
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

export function countTags(concerts: Concert[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const concert of concerts) {
    for (const id of withBroadTags(concert.tags)) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

/** "Beyoncé" becomes "beyonce". */
function normalise(text: string): string {
  return text
    .normalize("NFD")
    .replaceAll(/\p{Mark}/gu, "")
    .toLowerCase();
}

const byId = (a: Concert, b: Concert) => (a.id < b.id ? -1 : 1);
const byDate = (a: Concert, b: Concert) =>
  a.date === b.date ? 0 : a.date < b.date ? -1 : 1;

const COMPARE: Record<Sort, (a: Concert, b: Concert) => number> = {
  newest: (a, b) => byDate(b, a) || byId(a, b),
  oldest: (a, b) => byDate(a, b) || byId(a, b),
  views: (a, b) => b.viewCount - a.viewCount || byId(a, b),
  "least-viewed": (a, b) => a.viewCount - b.viewCount || byId(a, b),
  longest: (a, b) => b.duration - a.duration || byId(a, b),
};

export type Result = {
  concerts: Concert[];
  /** The number of results after a visitor adds the tag. */
  tagCounts: Map<string, number>;
  /** The number of results after a visitor chooses the size. */
  sizeCounts: Map<GroupSize, number>;
};

/** `favourites` are the ids to show if the visitor wants only favourites. */
export function browse(
  concerts: Concert[],
  view: View,
  favourites: string[] = [],
): Result {
  const words = normalise(view.search).split(/\s+/).filter(Boolean);
  const ids = view.shared?.ids ?? (view.favourites ? favourites : null);
  const only = ids && new Set(ids);

  const anySize = concerts.filter((concert) => {
    if (only && !only.has(concert.id)) return false;
    const year = yearOf(concert);
    if (view.from !== null && year < view.from) return false;
    if (view.to !== null && year > view.to) return false;
    if (view.tags.length > 0) {
      const tags = withBroadTags(concert.tags);
      if (!view.tags.every((id) => tags.has(id))) return false;
    }
    if (words.length === 0) return true;
    const text = normalise(`${concert.artistName ?? ""} ${concert.title}`);
    return words.every((word) => text.includes(word));
  });

  const sizeCounts = new Map<GroupSize, number>();
  for (const { groupSize } of anySize) {
    sizeCounts.set(groupSize, (sizeCounts.get(groupSize) ?? 0) + 1);
  }

  const found = view.size
    ? anySize.filter((concert) => concert.groupSize === view.size)
    : anySize;

  return {
    concerts: [...found].sort(COMPARE[view.sort]),
    tagCounts: countTags(found),
    sizeCounts,
  };
}
