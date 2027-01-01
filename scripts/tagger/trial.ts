import type Anthropic from "@anthropic-ai/sdk";
import { createHash } from "node:crypto";

import type { Facet } from "../../src/lib/vocabulary.ts";
import { readAnswer, type Answer } from "./answer.ts";
import { TRIAL_MODELS } from "./config.ts";
import { readJson, writeJson } from "./files.ts";
import { fetchImages } from "./images.ts";
import { askModel, collectBatches, type ModelRequest } from "./model.ts";
import { buildRequests, fromKey } from "./requests.ts";
import { typeFromTitle } from "./rules.ts";
import { decidedType, type Candidate } from "./store.ts";

/** What the review and the scores need from an answer. */
export type Tagged = Pick<Answer, "tags">;
export type TrialAnswers<T extends Tagged = Answer> = Record<string, T>;

export type Trial<T extends Tagged> = {
  /** The command that makes the answers. */
  command: string;
  /** The start of the names of its files in `.tagger/`. */
  prefix: string;
  /** What a person checks in the review. */
  facets: Facet[];
  buildRequests: (
    model: string,
    sample: Candidate[],
    onFailure: (videoId: string, error: unknown) => void,
  ) => AsyncIterable<ModelRequest>;
  read: (message: Anthropic.Message, candidate: Candidate) => T;
};

export const TAG_TRIAL: Trial<Answer> = {
  command: "trial",
  prefix: "",
  facets: ["genre", "instrument"],
  buildRequests: (model, sample, onFailure) =>
    buildRequests(model, sample, fetchImages, onFailure),
  read: (message, candidate) => readAnswer(message, decidedType(candidate)),
};

export const SAMPLE_SIZE = 50;

const SAMPLE_FILE = "trial-sample.json";
type Files = Pick<Trial<Tagged>, "prefix">;
const answersFile = ({ prefix }: Files, model: string) =>
  `${prefix}trial-answers-${model}.json`;
const batchesFile = ({ prefix }: Files, model: string) =>
  `${prefix}trial-batches-${model}.json`;
export const reviewFile = ({ prefix }: Files) => `${prefix}review.json`;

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
  trial: Trial<Tagged> = TAG_TRIAL,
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
      const pending = readJson<string[]>(batchesFile(trial, model)) ?? [];
      // A waiting batch is paid for, so it is collected even when there are older answers.
      if (!again && pending.length === 0 && readJson(answersFile(trial, model)))
        return;
      const replies =
        pending.length > 0
          ? collectBatches(client, batchesFile(trial, model))
          : askModel(
              client,
              batchesFile(trial, model),
              sample.length,
              trial.buildRequests(model, sample, (videoId, error) =>
                console.log(`${model} failed for ${videoId}: ${String(error)}`),
              ),
            );
      const answers: TrialAnswers<Tagged> = {};
      const usages: Anthropic.Usage[] = [];
      for await (const { key, message, error } of replies) {
        const { videoId } = fromKey(key);
        const candidate = sample.find(({ video }) => video.id === videoId);
        if (!candidate) continue;
        try {
          if (!message) throw new Error(error);
          if (message.usage) usages.push(message.usage);
          answers[videoId] = trial.read(message, candidate);
        } catch (problem) {
          console.log(`${model} failed for ${videoId}: ${String(problem)}`);
        }
      }
      if (Object.keys(answers).length === 0) {
        console.log(`${model}: every request failed, so nothing was saved`);
        return;
      }
      writeJson(answersFile(trial, model), answers);
      console.log(
        `${model}: answers for ${Object.keys(answers).length} of ${sample.length} concerts`,
      );
      if (usages.length > 0) {
        const average = (field: "input_tokens" | "output_tokens") =>
          Math.round(
            usages.reduce((sum, usage) => sum + usage[field], 0) /
              usages.length,
          );
        // For the estimates in config.ts.
        console.log(
          `${model}: on average ${average("input_tokens")} input and ${average("output_tokens")} output tokens`,
        );
      }
    }),
  );
}

export function loadTrial<T extends Tagged>(
  candidates: Candidate[],
  trial: Trial<T>,
) {
  const ids = readJson<string[]>(SAMPLE_FILE);
  if (!ids) throw new Error(`Run \`pnpm tagger ${trial.command}\` first`);
  const answers = Object.fromEntries(
    TRIAL_MODELS.map((model) => {
      const saved = readJson<TrialAnswers<T>>(answersFile(trial, model));
      if (!saved) {
        throw new Error(
          `${model} has no answers. Run \`pnpm tagger ${trial.command}\` first`,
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
