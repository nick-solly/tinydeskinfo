import {
  findTag,
  tagIds,
  withBroadTags,
  type Facet,
} from "../../src/lib/vocabulary.ts";
import type { AnswerTag } from "./answer.ts";
import type { Tagged, TrialAnswers } from "./trial.ts";

export type VideoReview = {
  verdicts: Record<string, "right" | "wrong">;
  missing: string[];
};
export type Review = Record<string, VideoReview>;

export type Score = {
  right: number;
  wrong: number;
  missing: number;
  /** Right tags that the model supported only with an image. */
  onlyFromImages: number;
  /** Genres that the model knew without support in the text. */
  rightFromKnowledge: number;
  wrongFromKnowledge: number;
};

const inFacet = (facet: Facet) => (id: string) => findTag(id)?.facet === facet;

export const scoreModel = (
  answers: TrialAnswers<Tagged>,
  review: Review,
  facet: Facet,
): Score => scoreTags(answers, review, inFacet(facet));

/**
 * Counts only tags with a verdict, so a part of the review can be scored too. A tag that was added
 * by hand counts as right. Videos without an answer from the model are left out.
 */
function scoreTags(
  answers: TrialAnswers<Tagged>,
  review: Review,
  isIncluded: (id: string) => boolean,
): Score {
  const score: Score = {
    right: 0,
    wrong: 0,
    missing: 0,
    onlyFromImages: 0,
    rightFromKnowledge: 0,
    wrongFromKnowledge: 0,
  };
  for (const [videoId, { verdicts, missing }] of Object.entries(review)) {
    const tags = answers[videoId]?.tags;
    if (!tags) continue;
    const given = new Set(tags.map(({ tag }) => tag));
    // The answer rules remove a broad tag when one of its specific tags is present.
    const covered = withBroadTags([...given]);
    const all: VideoReview["verdicts"] = {
      ...Object.fromEntries(missing.map((id) => [id, "right" as const])),
      ...verdicts,
    };
    for (const id of Object.keys(all).filter(isIncluded)) {
      if (!given.has(id)) {
        if (all[id] === "right" && !covered.has(id)) score.missing++;
        continue;
      }
      const verdict = all[id]!;
      score[verdict]++;
      const only = (wanted: AnswerTag["source"]) =>
        tags.every(({ tag, source }) => tag !== id || source === wanted);
      if (verdict === "right" && only("image")) score.onlyFromImages++;
      if (only("knowledge")) score[`${verdict}FromKnowledge`]++;
    }
  }
  return score;
}

export function formatScores(
  answers: Record<string, TrialAnswers<Tagged>>,
  review: Review,
  facets: Facet[] = ["genre", "instrument"],
) {
  const reviewed = Object.keys(review);
  const unknown = new Set(
    Object.values(review)
      .flatMap(({ verdicts, missing }) => [
        ...Object.keys(verdicts),
        ...missing,
      ])
      .filter((id) => !findTag(id)),
  );
  const warning = unknown.size
    ? [
        `Ignored in the review, because the vocabulary does not have them: ${[...unknown].join(", ")}`,
      ]
    : [];
  const lines = Object.entries(answers).flatMap(([model, modelAnswers]) => {
    const answered = reviewed.filter((id) => modelAnswers[id]).length;
    const scores = facets.map((facet) => {
      const score = scoreModel(modelAnswers, review, facet);
      const total = score.right + score.wrong;
      const percent = (total ? (100 * score.right) / total : 0).toFixed(1);
      const sources =
        facet !== "instrument"
          ? `${score.rightFromKnowledge} right and ${score.wrongFromKnowledge} wrong from knowledge`
          : `${score.onlyFromImages} right only from images`;
      return `${model} ${facet}: ${percent}% right (${score.right} of ${total}), ${score.missing} missing, ${sources}`;
    });
    return [
      `${model}: answers for ${answered} of ${reviewed.length} reviewed concerts`,
      ...scores,
      ...(facets.includes("vibe")
        ? describeVibes(model, modelAnswers, review)
        : []),
    ];
  });
  return [...warning, ...lines];
}

/** One line for each reviewed vibe, because a vibe that is often wrong must leave the vocabulary. */
function describeVibes(
  model: string,
  answers: TrialAnswers<Tagged>,
  review: Review,
) {
  // From all answers: the page saves a concert after a click, and without a vibe there is no click.
  const all = Object.values(answers);
  const withoutVibe = all.filter(({ tags }) => tags.length === 0);
  const lines = tagIds("vibe").flatMap((vibe) => {
    const score = scoreTags(answers, review, (id) => id === vibe);
    const { right, wrong, missing } = score;
    return right + wrong + missing > 0
      ? [`${model} ${vibe}: ${right} right, ${wrong} wrong, ${missing} missing`]
      : [];
  });
  // A repeated trial can give new vibes. The scores above leave them out.
  const notJudged = Object.entries(answers).flatMap(([id, { tags }]) => {
    const { verdicts = {}, missing = [] } = review[id] ?? {};
    return tags.filter(({ tag }) => !verdicts[tag] && !missing.includes(tag));
  });
  return [
    `${model}: ${withoutVibe.length} of ${all.length} answers have no vibe`,
    ...(notJudged.length > 0
      ? [`${model}: ${notJudged.length} vibes have no verdict yet`]
      : []),
    ...lines,
  ];
}
