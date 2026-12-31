import { findTag, LEAD_VOCALS, type Facet } from "../../src/lib/vocabulary.ts";
import type { AnswerTag } from "./answer.ts";
import type { TrialAnswers } from "./trial.ts";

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

/**
 * Counts only tags with a verdict, so a part of the review can be scored too. A tag that was added
 * by hand counts as right. Videos without an answer from the model are left out.
 */
export function scoreModel(
  answers: TrialAnswers,
  review: Review,
  facet: Facet,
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
    const covered = new Set([...given].map((id) => findTag(id)?.broad));
    if (!given.has(LEAD_VOCALS)) covered.delete(LEAD_VOCALS);
    const all: VideoReview["verdicts"] = {
      ...Object.fromEntries(missing.map((id) => [id, "right" as const])),
      ...verdicts,
    };
    for (const id of Object.keys(all).filter(inFacet(facet))) {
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
  answers: Record<string, TrialAnswers>,
  review: Review,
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
    const facets = (["genre", "instrument"] as const).map((facet) => {
      const score = scoreModel(modelAnswers, review, facet);
      const total = score.right + score.wrong;
      const percent = (total ? (100 * score.right) / total : 0).toFixed(1);
      const sources =
        facet === "genre"
          ? `${score.rightFromKnowledge} right and ${score.wrongFromKnowledge} wrong from knowledge`
          : `${score.onlyFromImages} right only from images`;
      return `${model} ${facet}: ${percent}% right (${score.right} of ${total}), ${score.missing} missing, ${sources}`;
    });
    return [
      `${model}: answers for ${answered} of ${reviewed.length} reviewed concerts`,
      ...facets,
    ];
  });
  return [...warning, ...lines];
}
