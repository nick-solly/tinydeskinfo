import { type Concert, countTags } from "~/lib/browse";
import { findTag, withBroadTags } from "~/lib/vocabulary";

const MAX_RESULTS = 6;
const GENRE_WEIGHT = 2;
/** How fast a favourite counts less after the choice of a concert that is similar to it. */
const COVERED_WEIGHT = 2;

export type Suggestion = {
  concert: Concert;
  /** The favourite that is most similar to it. */
  like: Concert;
};

// Equal tags in another order can differ in the last digits.
const round = (score: number) => Math.round(score * 1e9) / 1e9;

/**
 * For each concert, a number for each tag: a rare tag counts more than a common one, and a genre counts
 * double. Divided by the length, so that `similarity` needs only one sum.
 */
function vectorsOf(concerts: Concert[]): Map<string, Float64Array> {
  const weights = [...countTags(concerts)].map(([id, count]) => {
    const rarity = Math.log(concerts.length / count);
    const isGenre = findTag(id)?.facet === "genre";
    return { id, weight: isGenre ? rarity * GENRE_WEIGHT : rarity };
  });
  return new Map(
    concerts.map((concert) => {
      const tags = withBroadTags(concert.tags);
      const values = weights.map(({ id, weight }) =>
        tags.has(id) ? weight : 0,
      );
      const length = Math.hypot(...values);
      return [
        concert.id,
        Float64Array.from(values, (value) => (length > 0 ? value / length : 0)),
      ];
    }),
  );
}

/** Cosine similarity: 0 if nothing is shared, 1 if the tags are the same. */
function similarity(a: Float64Array, b: Float64Array): number {
  let sum = 0;
  for (let index = 0; index < a.length; index++) {
    sum += (a[index] ?? 0) * (b[index] ?? 0);
  }
  return round(sum);
}

/** For equal scores: first the same group size as the favourite, then the closest date, then the id. */
function compareEqual(a: Suggestion, b: Suggestion): number {
  const otherSize = ({ concert, like }: Suggestion) =>
    concert.groupSize === like.groupSize ? 0 : 1;
  const distance = ({ concert, like }: Suggestion) =>
    Math.abs(Date.parse(concert.date) - Date.parse(like.date));
  return (
    otherSize(a) - otherSize(b) ||
    distance(a) - distance(b) ||
    (a.concert.id < b.concert.id ? -1 : 1)
  );
}

/**
 * Concerts that are similar to the favourites, but are not favourites. Ids that are not in `concerts`
 * are ignored.
 *
 * Chooses one concert at a time. After each choice, the favourites that are similar to it count less.
 * So with 8 jazz favourites and 2 country favourites, country also gets a place.
 *
 * Do not use views or likes here. YouTube's Developer Policies (III.E.4.h) do not allow a score that
 * contains them.
 */
export function suggestConcerts(
  concerts: Concert[],
  favouriteIds: string[],
): Suggestion[] {
  const vectors = vectorsOf(concerts);
  const vectorOf = ({ id }: Concert) => vectors.get(id) ?? new Float64Array();
  const byId = new Map(concerts.map((concert) => [concert.id, concert]));
  const favourites = favouriteIds.flatMap((id) => {
    const concert = byId.get(id);
    return concert ? [{ concert, vector: vectorOf(concert), covered: 0 }] : [];
  });
  const first = favourites[0];
  if (!first) return [];

  const isFavourite = new Set(favouriteIds);
  let candidates = concerts
    .filter(({ id }) => !isFavourite.has(id))
    .map((concert) => {
      const vector = vectorOf(concert);
      const scores = favourites.map((favourite) =>
        similarity(vector, favourite.vector),
      );
      let like = first.concert;
      let highest = 0;
      favourites.forEach((favourite, index) => {
        const score = scores[index] ?? 0;
        if (score > highest) {
          highest = score;
          like = favourite.concert;
        }
      });
      return { concert, like, scores };
    });

  const chosen: Suggestion[] = [];
  while (chosen.length < MAX_RESULTS) {
    let best: (typeof candidates)[number] | undefined;
    let bestScore = 0;
    for (const candidate of candidates) {
      let sum = 0;
      for (let index = 0; index < favourites.length; index++) {
        const score = candidate.scores[index] ?? 0;
        const covered = favourites[index]?.covered ?? 0;
        sum += score ** 2 / (1 + COVERED_WEIGHT * covered);
      }
      const score = round(sum);
      if (score === 0 || score < bestScore) continue;
      if (!best || score > bestScore || compareEqual(candidate, best) < 0) {
        best = candidate;
        bestScore = score;
      }
    }
    if (!best) break;
    const { concert, like, scores } = best;
    chosen.push({ concert, like });
    candidates = candidates.filter((candidate) => candidate !== best);
    favourites.forEach((favourite, index) => {
      favourite.covered += (scores[index] ?? 0) ** 2;
    });
  }
  return chosen;
}

/** The most similar concerts first: the suggestions for a visitor with only this favourite. */
export function similarConcerts(concerts: Concert[], open: Concert): Concert[] {
  return suggestConcerts(concerts, [open.id]).map(({ concert }) => concert);
}
