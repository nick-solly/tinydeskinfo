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

/** What an import saves and skips. It reads and writes no database. */
export function planImport(
  sample: Candidate[],
  answers: Record<string, TrialAnswers>,
  review: Review,
) {
  const reviewed = sample.filter(({ video }) => review[video.id]);
  const hasAnswer = ({ video, concert }: Candidate) =>
    !!(concert ?? answers[TAGGING_MODEL]?.[video.id]);
  const items = reviewed.filter(hasAnswer).map((candidate) => {
    const { verdicts, missing } = review[candidate.video.id]!;
    // The vocabulary can have changed since the review.
    const withVerdict = (verdict: "right" | "wrong") =>
      Object.keys(verdicts).filter(
        (tag) => verdicts[tag] === verdict && findTag(tag),
      );
    return {
      candidate,
      accept: [
        ...new Set([...withVerdict("right"), ...missing.filter(findTag)]),
      ],
      reject: withVerdict("wrong"),
    };
  });
  const inSample = new Set(reviewed.map(({ video }) => video.id));
  return {
    items,
    videos: items.length,
    right: items.reduce((sum, { accept }) => sum + accept.length, 0),
    wrong: items.reduce((sum, { reject }) => sum + reject.length, 0),
    noAnswer: reviewed
      .filter((candidate) => !hasAnswer(candidate))
      .map(({ video }) => video.id),
    notInSample: Object.keys(review).filter((id) => !inSample.has(id)),
  };
}

/** Saves the review as manual tags. Returns what it saved and skipped. */
export async function importReview(
  db: Database,
  sample: Candidate[],
  answers: Record<string, TrialAnswers>,
  review: Review,
) {
  const plan = planImport(sample, answers, review);
  for (const { candidate, accept, reject } of plan.items) {
    const { id } = candidate.video;
    if (!candidate.concert) {
      // An empty hash makes the next run tag this video as usual.
      await saveConcert(db, candidate, {
        inputHash: "",
        model: TAGGING_MODEL,
        answer: answers[TAGGING_MODEL]![id]!,
      });
    }
    await saveCorrection(db, id, { fields: {}, accept, reject });
  }
  return plan;
}
