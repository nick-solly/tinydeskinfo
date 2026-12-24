import Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";

import { parseCommand } from "./args.ts";
import { estimateCost, TAGGING_MODEL, TRIAL_MODELS } from "./config.ts";
import { readJson, writeText } from "./files.ts";
import { fetchImages } from "./images.ts";
import { importReview } from "./importReview.ts";
import { askModel, collectBatches } from "./model.ts";
import { serveReview } from "./review.ts";
import { runTagger } from "./run.ts";
import { assertWriteAllowed, describeDatabase } from "./safety.ts";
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

function requireEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}`);
  return value;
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
  const args = parseCommand(process.argv.slice(2));
  if (args.command === "help") {
    console.log(HELP);
    return;
  }
  const url = requireEnv("DATABASE_URL");
  const write = "write" in args && args.write === true;
  const production = "production" in args && args.production === true;
  console.log(`Database: ${describeDatabase(url)}`);
  assertWriteAllowed({ url, write, production });
  // Fail before any work or cost, not after.
  if (args.command === "trial" || (args.command === "run" && write)) {
    requireEnv("ANTHROPIC_API_KEY");
  }
  if (write && production) {
    requireEnv("REVALIDATE_URL");
    requireEnv("REVALIDATE_SECRET");
  }

  const { db, close } = connect(url);
  try {
    switch (args.command) {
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
            all: args.all,
            scheduled: args.scheduled,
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
        await runTrial(new Anthropic(), await loadCandidates(db), args.again);
        return;
      }
      case "review": {
        const { sample, answers } = loadTrial(await loadCandidates(db));
        serveReview(sample, answers);
        return;
      }
      case "import-review": {
        const review = JSON.parse(readFileSync(args.file, "utf8")) as Review;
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
        const { videoId, correction } = args;
        console.log(videoId, correction);
        if (!write) {
          console.log("Dry run. Add --write to save.");
          return;
        }
        await saveCorrection(db, videoId, correction);
        if (correction.fields.type) {
          console.log("The next run tags this video again.");
        }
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
