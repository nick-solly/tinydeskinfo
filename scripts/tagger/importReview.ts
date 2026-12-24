import { findTag } from "../../src/lib/vocabulary.ts";
import { TAGGING_MODEL } from "./config.ts";
import type { Review } from "./score.ts";
import {
  saveConcert,
  saveCorrection,
  type Candidate,
  type Database,
} from "./store.ts";
import type { TrialAnswers } from "./trial.ts";

/** Saves the review as manual tags. Returns the number of videos. */
export async function importReview(
  db: Database,
  sample: Candidate[],
  answers: Record<string, TrialAnswers>,
  review: Review,
) {
  let saved = 0;
  for (const candidate of sample) {
    const { id } = candidate.video;
    const videoReview = review[id];
    if (!videoReview) continue;

    if (!candidate.concert) {
      const answer = answers[TAGGING_MODEL]?.[id];
      if (!answer) {
        console.log(`Skipped ${id}: ${TAGGING_MODEL} has no trial answer`);
        continue;
      }
      // An empty hash makes the next run tag this video as usual.
      await saveConcert(db, candidate, {
        inputHash: "",
        model: TAGGING_MODEL,
        answer,
      });
    }
    const withVerdict = (verdict: "right" | "wrong") =>
      Object.keys(videoReview.verdicts).filter(
        (tag) => videoReview.verdicts[tag] === verdict,
      );
    await saveCorrection(db, id, {
      fields: {},
      // The vocabulary can have changed since the review.
      accept: [...withVerdict("right"), ...videoReview.missing].filter(findTag),
      reject: withVerdict("wrong"),
    });
    saved++;
  }
  return saved;
}
