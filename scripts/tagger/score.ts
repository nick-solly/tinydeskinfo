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

/** Counts only tags with a verdict, so a part of the review can be scored too. */
export function scoreModel(
  answers: TrialAnswers,
  review: Review,
  facet: Facet,
): Score {
  const score: Score = { right: 0, wrong: 0, missing: 0, onlyFromImages: 0 };
  for (const [videoId, { verdicts, missing }] of Object.entries(review)) {
    const tags = answers[videoId]?.tags ?? [];
    const given = new Set(tags.map(({ tag }) => tag));
    for (const id of Object.keys(verdicts).filter(inFacet(facet))) {
      if (!given.has(id)) {
        if (verdicts[id] === "right") score.missing++;
        continue;
      }
      score[verdicts[id]!]++;
      const sources = tags.filter(({ tag }) => tag === id);
      if (
        verdicts[id] === "right" &&
        sources.every(({ source }) => source === "image")
      ) {
        score.onlyFromImages++;
      }
    }
    score.missing += missing.filter(inFacet(facet)).length;
  }
  return score;
}

export function formatScores(
  answers: Record<string, TrialAnswers>,
  review: Review,
) {
  return Object.entries(answers).flatMap(([model, modelAnswers]) =>
    (["genre", "instrument"] as const).map((facet) => {
      const score = scoreModel(modelAnswers, review, facet);
      const total = score.right + score.wrong;
      const percent = total ? Math.round((100 * score.right) / total) : 0;
      return `${model} ${facet}: ${percent}% right (${score.right} of ${total}), ${score.missing} missing, ${score.onlyFromImages} right only from images`;
    }),
  );
}
