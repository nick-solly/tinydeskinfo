import { type Concert, countTags } from "~/lib/browse";
import { type Facet, findTag, withBroadTags } from "~/lib/vocabulary";

const MAX_RESULTS = 6;
/**
 * How much each kind of tag counts. With a higher weight for vibes, a visitor with 9 rock favourites and
 * 1 latin favourite gets a latin suggestion less often.
 */
const WEIGHTS: Record<Facet, number> = { genre: 2, vibe: 0.7, instrument: 1 };
/** How fast a favourite counts less after the choice of a concert that is similar to it. */
const COVERED_WEIGHT = 2;

export type Suggestion = {
  concert: Concert;
  /** The favourite that is most similar to it. If several are equal, the first one in the list. */
  like: Concert;
};

type Favourite = {
  concert: Concert;
  vector: Float64Array;
  /** Grows with each chosen concert that is similar to it. */
  covered: number;
};

type Candidate = Suggestion & {
  /** The similarity to each favourite, in the order of the favourites. */
  scores: number[];
};

// Equal tags in another order can differ in the last digits.
const round = (score: number) => Math.round(score * 1e9) / 1e9;

/** The list of concerts does not change while the page is open, so its vectors are needed only once. */
const knownVectors = new WeakMap<Concert[], Map<string, Float64Array>>();

/**
 * For each concert, a number for each tag: its weight, and more for a rare tag than for a common one.
 * Divided by the length, so that `similarity` needs only one sum.
 */
function vectorsOf(concerts: Concert[]): Map<string, Float64Array> {
  const known = knownVectors.get(concerts);
  if (known) return known;

  const weights = [...countTags(concerts)].map(([id, count]) => {
    const rarity = Math.log(concerts.length / count);
    return { id, weight: rarity * WEIGHTS[findTag(id)?.facet ?? "instrument"] };
  });
  const vectors = new Map(
    concerts.map((concert) => {
      const tags = withBroadTags(concert.tags);
      const values = weights.map(({ id, weight }) =>
        tags.has(id) ? weight : 0,
      );
      // 1 for a concert without a tag that says anything, because a number cannot be divided by 0.
      const length = Math.hypot(...values) || 1;
      return [
        concert.id,
        new Float64Array(values.map((value) => value / length)),
      ];
    }),
  );
  knownVectors.set(concerts, vectors);
  return vectors;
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

/** The candidate with the highest score. Undefined if none is similar to a favourite. */
function bestOf(
  candidates: Candidate[],
  favourites: Favourite[],
): Candidate | undefined {
  let best: Candidate | undefined;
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
  return best;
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
  const favourites: Favourite[] = favouriteIds.flatMap((id) => {
    const concert = byId.get(id);
    return concert ? [{ concert, vector: vectorOf(concert), covered: 0 }] : [];
  });
  const first = favourites[0];
  if (!first) return [];

  const favouriteSet = new Set(favouriteIds);
  let candidates: Candidate[] = concerts
    .filter(({ id }) => !favouriteSet.has(id))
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
    const best = bestOf(candidates, favourites);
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

/**
 * The most similar concerts first: the suggestions for a visitor with only this favourite. `open` must
 * be one of `concerts`.
 */
export function similarConcerts(concerts: Concert[], open: Concert): Concert[] {
  return suggestConcerts(concerts, [open.id]).map(({ concert }) => concert);
}
