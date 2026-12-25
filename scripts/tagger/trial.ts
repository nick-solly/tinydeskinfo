import type Anthropic from "@anthropic-ai/sdk";
import { createHash } from "node:crypto";

import { readAnswer, type Answer } from "./answer.ts";
import { TRIAL_MODELS } from "./config.ts";
import { readJson, writeJson } from "./files.ts";
import { fetchImages } from "./images.ts";
import { askModel, collectBatches } from "./model.ts";
import { buildRequests, fromKey } from "./requests.ts";
import { typeFromTitle } from "./rules.ts";
import { decidedType, type Candidate } from "./store.ts";

export type TrialAnswers = Record<string, Answer>;

export const SAMPLE_SIZE = 50;

const SAMPLE_FILE = "trial-sample.json";
const answersFile = (model: string) => `trial-answers-${model}.json`;
const batchesFile = (model: string) => `trial-batches-${model}.json`;

/** 30 concerts from before 2017, then 10 home, 5 festival and 5 desk concerts from later years. */
export function chooseSample(candidates: Candidate[]): Candidate[] {
  const groupOf = ({ video }: Candidate) => {
    const type = typeFromTitle(video.title, video.duration);
    if (video.publishedAt.getUTCFullYear() < 2017) {
      return type === "desk" ? "early" : null;
    }
    if (type === "home" || type === "desk") return type;
    // Videos with several artists start with "Tiny Desk Meets globalFEST".
    const festival = /globalfest|sxsw|afropunk/i.test(video.title);
    const several = /^tiny desk meets (globalfest|afropunk$)/i.test(
      video.title,
    );
    return festival && !several ? "festival" : null;
  };
  // The order looks random, but it is the same every time.
  const order = (item: Candidate) =>
    createHash("sha256").update(item.video.id).digest("hex");
  const sorted = [...candidates].sort((a, b) =>
    order(a).localeCompare(order(b)),
  );
  const take = (group: string, count: number) =>
    sorted.filter((item) => groupOf(item) === group).slice(0, count);
  return [
    ...take("early", 30),
    ...take("home", 10),
    ...take("festival", 5),
    ...take("desk", 5),
  ];
}

/** Saves answers to local files only. */
export async function runTrial(
  client: Anthropic,
  candidates: Candidate[],
  again: boolean,
) {
  let ids = readJson<string[]>(SAMPLE_FILE);
  if (!ids) {
    ids = chooseSample(candidates).map(({ video }) => video.id);
    if (ids.length < SAMPLE_SIZE) {
      throw new Error(
        `The sample needs ${SAMPLE_SIZE} concerts, but only ${ids.length} were found`,
      );
    }
  }
  writeJson(SAMPLE_FILE, ids);
  const sample = candidates.filter(({ video }) => ids.includes(video.id));

  await Promise.all(
    TRIAL_MODELS.map(async (model) => {
      const pending = readJson<string[]>(batchesFile(model)) ?? [];
      // A waiting batch is paid for, so it is collected even when there are older answers.
      if (!again && pending.length === 0 && readJson(answersFile(model)))
        return;
      const replies =
        pending.length > 0
          ? collectBatches(client, batchesFile(model))
          : askModel(
              client,
              batchesFile(model),
              sample.length,
              buildRequests(model, sample, fetchImages, (videoId, error) =>
                console.log(`${model} failed for ${videoId}: ${String(error)}`),
              ),
            );
      const answers: TrialAnswers = {};
      for await (const { key, message, error } of replies) {
        const { videoId } = fromKey(key);
        const candidate = sample.find(({ video }) => video.id === videoId);
        if (!candidate) continue;
        try {
          if (!message) throw new Error(error);
          answers[videoId] = readAnswer(message, decidedType(candidate));
        } catch (problem) {
          console.log(`${model} failed for ${videoId}: ${String(problem)}`);
        }
      }
      if (Object.keys(answers).length === 0) {
        console.log(`${model}: every request failed, so nothing was saved`);
        return;
      }
      writeJson(answersFile(model), answers);
      console.log(
        `${model}: answers for ${Object.keys(answers).length} of ${sample.length} concerts`,
      );
    }),
  );
}

export function loadTrial(candidates: Candidate[]) {
  const ids = readJson<string[]>(SAMPLE_FILE);
  if (!ids) throw new Error("Run `pnpm tagger trial` first");
  const answers = Object.fromEntries(
    TRIAL_MODELS.map((model) => {
      const saved = readJson<TrialAnswers>(answersFile(model));
      if (!saved) {
        throw new Error(
          `${model} has no answers. Run \`pnpm tagger trial\` first`,
        );
      }
      return [model, saved];
    }),
  );
  return {
    sample: candidates.filter(({ video }) => ids.includes(video.id)),
    answers,
  };
}
