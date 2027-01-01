/** The rules for the favourites of a visitor. They are YouTube ids, in the order of saving. */

const YOUTUBE_ID = /^[\w-]{11}$/;

/** The concerts from a link that a visitor copied. */
export type SharedList = {
  ids: string[];
  /** The number of concerts when the link was made. Higher than `ids` if an app cut the link. */
  count: number;
};

function validIds(values: unknown[]): string[] {
  const ids = values.filter(
    (value): value is string =>
      typeof value === "string" && YOUTUBE_ID.test(value),
  );
  return [...new Set(ids)];
}

/** Reads the stored text. Damaged text is an empty list. */
export function parseFavourites(stored: string | null): string[] {
  try {
    const values: unknown = JSON.parse(stored ?? "[]");
    return Array.isArray(values) ? validIds(values) : [];
  } catch {
    return [];
  }
}

export function toggleFavourite(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];
}

/** New ids go to the end. Nothing is removed. */
export function combineFavourites(ids: string[], added: string[]): string[] {
  return [...new Set([...ids, ...added])];
}

/** The part of a link after the address. Browsers do not send it to the server. */
export function sharedHash({ ids, count }: SharedList): string {
  return `#favourites=${count}:${ids.join(",")}`;
}

/** Null if the URL has no list. An id that is cut in the middle is ignored. */
export function parseSharedHash(hash: string): SharedList | null {
  // Some apps encode these two characters. Not decodeURIComponent, because it fails on a cut code.
  const text = hash.replaceAll(/%3A/gi, ":").replaceAll(/%2C/gi, ",");
  const match = /^#favourites=(\d{1,6}):(.*)$/.exec(text);
  if (!match) return null;
  const ids = validIds((match[2] ?? "").split(","));
  return { ids, count: Math.max(Number(match[1]), ids.length) };
}
