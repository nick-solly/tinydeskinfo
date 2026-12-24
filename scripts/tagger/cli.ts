import Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { findTag } from "../../src/lib/vocabulary.ts";
import {
  CONCERT_TYPES,
  GROUP_SIZES,
  type ConcertType,
  type GroupSize,
} from "../../src/server/db/schema.ts";
import { estimateCost, TAGGING_MODEL, TRIAL_MODELS } from "./config.ts";
import { readJson, writeText } from "./files.ts";
import { fetchImages } from "./images.ts";
import { importReview } from "./importReview.ts";
import { askModel, collectBatches } from "./model.ts";
import { serveReview } from "./review.ts";
import { runTagger } from "./run.ts";
import { assertWriteAllowed } from "./safety.ts";
import { formatScores, type Review } from "./score.ts";
import {
  connect,
  countImageTags,
  deleteImageTags,
  loadCandidates,
  saveCorrection,
} from "./store.ts";
import { loadTrial, runTrial } from "./trial.ts";

const HELP = `pnpm tagger <command>

  run                    Tag new and changed videos
      --all              Tag every video again. If you stop it while it waits for a batch,
                         continue without --all, or it pays for the saved videos again.
                         Failures from before the stop are then not repeated
      --scheduled        Stop if the data is old or if there is too much work
  trial                  Tag 50 concerts with each trial model (local files only)
      --again            Repeat a finished trial
  review                 Open a local page to check the trial
  import-review <file>   Show the scores, and save the review as corrections
  correct <video-id>     Correct one video
      --type, --artist, --size, --performed-on, --add <tag>, --reject <tag>
      If the id starts with "-", put it last, after "--"
  delete-image-tags      Delete every tag that came from an image

Commands that change the database do a dry run. Add --write to save, and
--production if the database is not on this computer.`;

const BATCHES_FILE = "run-batches.json";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    write: { type: "boolean", default: false },
    production: { type: "boolean", default: false },
    all: { type: "boolean", default: false },
    scheduled: { type: "boolean", default: false },
    again: { type: "boolean", default: false },
    type: { type: "string" },
    artist: { type: "string" },
    size: { type: "string" },
    "performed-on": { type: "string" },
    add: { type: "string", multiple: true, default: [] },
    reject: { type: "string", multiple: true, default: [] },
  },
});
const [command, argument] = positionals;

function requireEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}`);
  return value;
}

function oneOf<T extends string>(
  name: string,
  value: string,
  allowed: readonly T[],
): T {
  const found = allowed.find((item) => item === value);
  if (!found) throw new Error(`--${name} must be one of ${allowed.join(", ")}`);
  return found;
}

async function updateSite() {
  const response = await fetch(requireEnv("REVALIDATE_URL"), {
    method: "POST",
    headers: { Authorization: `Bearer ${requireEnv("REVALIDATE_SECRET")}` },
  });
  if (!response.ok) {
    throw new Error(
      `The data is saved, but /api/revalidate returned ${response.status}`,
    );
  }
}

async function main() {
  if (!command) {
    console.log(HELP);
    return;
  }
  const url = requireEnv("DATABASE_URL");
  const { write, production } = values;
  assertWriteAllowed({ url, write, production });
  if (write && production) {
    // Fail before any cost, not after.
    requireEnv("REVALIDATE_URL");
    requireEnv("REVALIDATE_SECRET");
  }

  const { db, close } = connect(url);
  try {
    switch (command) {
      case "run": {
        // The client needs a key, so a dry run does not create one.
        const client = () => new Anthropic();
        const { report, ok } = await runTagger(
          {
            db,
            fetchImages,
            collectPending: () => collectBatches(client(), BATCHES_FILE),
            ask: (count, requests) =>
              askModel(client(), BATCHES_FILE, count, requests),
          },
          {
            model: TAGGING_MODEL,
            write,
            all: values.all,
            scheduled: values.scheduled,
          },
        );
        console.log(report);
        if (!write) {
          if (readJson<string[]>(BATCHES_FILE)?.length) {
            console.log(
              "Batches from an interrupted run are waiting. The next run with --write collects them first, so it can cost less.",
            );
          }
          return;
        }
        console.log(`\nReport: ${writeText("report.txt", report)}`);
        if (!ok) process.exitCode = 1;
        break;
      }
      case "trial": {
        for (const model of TRIAL_MODELS) {
          console.log(
            `${model}: about USD ${estimateCost(model, 50).toFixed(2)}`,
          );
        }
        await runTrial(new Anthropic(), await loadCandidates(db), values.again);
        return;
      }
      case "review": {
        const { sample, answers } = loadTrial(await loadCandidates(db));
        serveReview(sample, answers);
        return;
      }
      case "import-review": {
        if (!argument) throw new Error("Give the review file");
        const review = JSON.parse(readFileSync(argument, "utf8")) as Review;
        const { sample, answers } = loadTrial(await loadCandidates(db));
        console.log(formatScores(answers, review).join("\n"));
        if (!write) {
          console.log("Dry run. Add --write to save the corrections.");
          return;
        }
        const saved = await importReview(db, sample, answers, review);
        console.log(`Saved corrections for ${saved} videos`);
        break;
      }
      case "correct": {
        if (!argument) throw new Error("Give the video id");
        const tags = [...values.add, ...values.reject];
        const unknown = tags.filter((tag) => !findTag(tag));
        if (unknown.length) {
          throw new Error(`Not in the vocabulary: ${unknown.join(", ")}`);
        }
        const correction = {
          fields: {
            ...(values.type && {
              type: oneOf<ConcertType>("type", values.type, CONCERT_TYPES),
            }),
            ...(values.artist && { artistName: values.artist }),
            ...(values.size && {
              groupSize: oneOf<GroupSize>("size", values.size, GROUP_SIZES),
            }),
            ...(values["performed-on"] && {
              performedOn: values["performed-on"],
            }),
          },
          accept: values.add,
          reject: values.reject,
        };
        console.log(argument, correction);
        if (!write) {
          console.log("Dry run. Add --write to save.");
          return;
        }
        await saveCorrection(db, argument, correction);
        if (values.type) console.log("The next run tags this video again.");
        break;
      }
      case "delete-image-tags": {
        console.log(`${await countImageTags(db)} tags came from images`);
        if (!write) {
          console.log("Dry run. Add --write to delete them.");
          return;
        }
        await deleteImageTags(db);
        break;
      }
      default:
        throw new Error(`Unknown command: ${command}\n\n${HELP}`);
    }
    if (production) await updateSite();
  } finally {
    await close();
  }
}

await main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
