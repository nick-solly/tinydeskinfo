import { type Concert, countTags, withBroadTags } from "~/lib/browse";
import { findTag } from "~/lib/vocabulary";

const MAX_RESULTS = 6;
const GENRE_WEIGHT = 2;

/**
 * The most similar concerts first. Compares genres and instruments: a rare tag counts more than a
 * common one, and a genre counts double.
 *
 * Do not use views or likes here. YouTube's Developer Policies (III.E.4.h) do not allow a score that
 * contains them.
 */
export function similarConcerts(concerts: Concert[], open: Concert): Concert[] {
  const counts = countTags(concerts);

  const weight = (id: string) => {
    const rarity = Math.log(
      concerts.length / (counts.get(id) ?? concerts.length),
    );
    return findTag(id)?.facet === "genre" ? rarity * GENRE_WEIGHT : rarity;
  };
  const lengthOf = (tags: Set<string>) => Math.hypot(...[...tags].map(weight));

  const openTags = withBroadTags(open.tags);
  const openLength = lengthOf(openTags);

  /** Cosine similarity: 0 if nothing is shared, 1 if the tags are the same. */
  const scoreOf = (concert: Concert) => {
    const tags = withBroadTags(concert.tags);
    const lengths = openLength * lengthOf(tags);
    if (lengths === 0) return 0;
    let shared = 0;
    for (const id of tags) {
      if (openTags.has(id)) shared += weight(id) ** 2;
    }
    // Rounded, because equal tags in another order can differ in the last digits.
    return Number((shared / lengths).toFixed(9));
  };

  const otherSize = (concert: Concert) =>
    concert.groupSize === open.groupSize ? 0 : 1;
  const distance = (concert: Concert) =>
    Math.abs(Date.parse(concert.date) - Date.parse(open.date));

  return concerts
    .filter(({ id }) => id !== open.id)
    .map((concert) => ({ concert, score: scoreOf(concert) }))
    .filter(({ score }) => score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        otherSize(a.concert) - otherSize(b.concert) ||
        distance(a.concert) - distance(b.concert) ||
        (a.concert.id < b.concert.id ? -1 : 1),
    )
    .slice(0, MAX_RESULTS)
    .map(({ concert }) => concert);
}
