import { findTag, type Facet } from "../../src/lib/vocabulary.ts";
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
  const score: Score = { right: 0, wrong: 0, missing: 0, onlyFromImages: 0 };
  for (const [videoId, { verdicts, missing }] of Object.entries(review)) {
    const tags = answers[videoId]?.tags;
    if (!tags) continue;
    const given = new Set(tags.map(({ tag }) => tag));
    // The answer rules remove a broad tag when one of its specific tags is present.
    const covered = new Set([...given].map((id) => findTag(id)?.broad));
    const all: VideoReview["verdicts"] = {
      ...Object.fromEntries(missing.map((id) => [id, "right" as const])),
      ...verdicts,
    };
    for (const id of Object.keys(all).filter(inFacet(facet))) {
      if (!given.has(id)) {
        if (all[id] === "right" && !covered.has(id)) score.missing++;
        continue;
      }
      score[all[id]!]++;
      const sources = tags.filter(({ tag }) => tag === id);
      if (
        all[id] === "right" &&
        sources.every(({ source }) => source === "image")
      ) {
        score.onlyFromImages++;
      }
    }
  }
  return score;
}

export function formatScores(
  answers: Record<string, TrialAnswers>,
  review: Review,
) {
  const reviewed = Object.keys(review);
  return Object.entries(answers).flatMap(([model, modelAnswers]) => {
    const answered = reviewed.filter((id) => modelAnswers[id]).length;
    const facets = (["genre", "instrument"] as const).map((facet) => {
      const score = scoreModel(modelAnswers, review, facet);
      const total = score.right + score.wrong;
      const percent = (total ? (100 * score.right) / total : 0).toFixed(1);
      return `${model} ${facet}: ${percent}% right (${score.right} of ${total}), ${score.missing} missing, ${score.onlyFromImages} right only from images`;
    });
    return [
      `${model}: answers for ${answered} of ${reviewed.length} reviewed concerts`,
      ...facets,
    ];
  });
}
