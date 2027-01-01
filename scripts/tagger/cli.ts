import Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";
import { setTimeout } from "node:timers/promises";

import { parseCommand } from "./args.ts";
import { estimateCost, TAGGING_MODEL, TRIAL_MODELS } from "./config.ts";
import { readJson, writeText } from "./files.ts";
import { fetchImages } from "./images.ts";
import { importReview, planImport } from "./importReview.ts";
import { askModel, collectBatches } from "./model.ts";
import { serveReview } from "./review.ts";
import { runTagger } from "./run.ts";
import { assertWriteAllowed, describeDatabase } from "./safety.ts";
import { formatScores, type Review } from "./score.ts";
import { openPage } from "./sites/page.ts";
import { checkSites, findSites } from "./sites/run.ts";
import { requireArtist, setSite } from "./sites/store.ts";
import {
  connect,
  countTags,
  deleteTags,
  loadCandidates,
  requireConcert,
  saveCorrection,
  type Database,
} from "./store.ts";
import { loadTrial, runTrial } from "./trial.ts";

const HELP = `pnpm tagger <command>

  run                    Tag new and changed videos
      --all              Tag every video again. If you stop it before "All batches are
                         sent", run --all again. After that line, continue without --all,
                         or it pays for the saved videos again. Failures from before the
                         stop are then not repeated
      --scheduled        Stop if the data is old or if there is too much work
  trial                  Tag 50 concerts with each trial model (saves local files only).
                         It costs money at once (less than USD 2) and has no dry run
      --again            Repeat a finished trial
  review                 Open a local page to check the trial
  import-review <file>   Show the scores, and save the review as corrections
  correct <video-id>     Correct one video
      --type, --artist, --size, --performed-on, --add <tag>, --reject <tag>
      If the id starts with "-", put it last, after "--"
  delete-image-tags      Delete every tag that came from an image
  delete-knowledge-tags  Delete every genre that the model knew without support in the text
  find-sites             Search the website of each artist that was not searched yet
      --scheduled        Stop if there is too much work
  check-sites            Open every link again, and hide the ones that no longer belong to the
                         artist
  set-site <artist>      Set the website of one artist. Write the name as the site shows it
      --url <address>, or --none for no website

Commands that change the database do a dry run. Add --write to save, and
--production if the database is not on this computer.`;

const RETRY_DELAY_MS = 90_000;
const BATCHES_FILE = "run-batches.json";

/** What the two jobs for websites need. */
function siteDependencies(db: Database) {
  let client: Anthropic | undefined;
  return {
    db,
    openPage,
    pause: async () => {
      console.log(
        "Some pages did not load. Waiting before the second visit...",
      );
      await setTimeout(RETRY_DELAY_MS);
    },
    // Many searches at once can reach the rate limit, so the SDK tries longer than usual. A dry run
    // does not ask anything, and then no key is needed.
    ask: (params: Anthropic.MessageCreateParamsNonStreaming) =>
      (client ??= new Anthropic({ maxRetries: 6 })).messages.create(params),
  };
}

function requireEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}`);
  return value;
}

function messageOf(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  // A refused connection to localhost has a code but no message.
  const { code } = error as NodeJS.ErrnoException;
  return [error.message, code, error.name].find(Boolean)!;
}

/** The message of the error and of each cause, without the connection string. */
function describeError(error: unknown) {
  const lines: string[] = [];
  const seen = new Set<unknown>();
  let item = error;
  while (item && !seen.has(item)) {
    seen.add(item);
    lines.push(messageOf(item));
    item = item instanceof Error ? item.cause : undefined;
  }
  const text = lines.join("\n");
  const url = process.env.DATABASE_URL;
  return url ? text.replaceAll(url, "DATABASE_URL") : text;
}

async function updateSite() {
  const url = requireEnv("REVALIDATE_URL");
  const secret = requireEnv("REVALIDATE_SECRET");
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
    });
    if (!response.ok) {
      throw new Error(`/api/revalidate returned ${response.status}`);
    }
  } catch (error) {
    // A network failure of fetch gives its reason in the cause.
    const reason = messageOf((error as Error).cause ?? error);
    throw new Error(
      `The data is saved, but the site was not updated: ${reason}. The next hourly refresh updates it.`,
    );
  }
}

function reportImport(
  plan: ReturnType<typeof planImport>,
  action: "Would save" | "Saved",
) {
  console.log(
    `${action} ${plan.videos} videos: ${plan.right} right tags, ${plan.wrong} wrong tags.`,
  );
  const { noAnswer, notInSample } = plan;
  if (notInSample.length) {
    console.log(
      `Skipped ${notInSample.length} videos that are not in the trial sample: ${notInSample.join(", ")}`,
    );
  }
  if (noAnswer.length) {
    console.log(
      `Skipped ${noAnswer.length} videos without a trial answer from ${TAGGING_MODEL}: ${noAnswer.join(", ")}\nImport the review again after the full run, and before you correct tags by hand.`,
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
  if (
    args.command === "trial" ||
    (write && ["run", "find-sites", "check-sites"].includes(args.command))
  ) {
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
          reportImport(planImport(sample, answers, review), "Would save");
          console.log("Dry run. Add --write to save the corrections.");
          return;
        }
        const saved = await importReview(db, sample, answers, review);
        reportImport(saved, "Saved");
        if (saved.noAnswer.length || saved.notInSample.length) {
          process.exitCode = 1;
        }
        break;
      }
      case "correct": {
        const { videoId, correction } = args;
        console.log(videoId, correction);
        if (!write) {
          await requireConcert(db, videoId);
          console.log("Dry run. Add --write to save.");
          return;
        }
        await saveCorrection(db, videoId, correction);
        if (correction.fields.type) {
          console.log("The next run tags this video again.");
        }
        break;
      }
      case "delete-image-tags":
      case "delete-knowledge-tags": {
        const source =
          args.command === "delete-image-tags" ? "image" : "knowledge";
        console.log(
          `${await countTags(db, source)} tags have source ${source}`,
        );
        if (!write) {
          console.log("Dry run. Add --write to delete them.");
          return;
        }
        await deleteTags(db, source);
        break;
      }
      case "find-sites":
      case "check-sites": {
        const { report, ok } =
          args.command === "find-sites"
            ? await findSites(siteDependencies(db), {
                write,
                scheduled: args.scheduled,
              })
            : await checkSites(siteDependencies(db), { write });
        console.log(report);
        if (!write) return;
        console.log(`\nReport: ${writeText(`${args.command}.txt`, report)}`);
        if (!ok) process.exitCode = 1;
        break;
      }
      case "set-site": {
        console.log(`${args.artist}: ${args.url ?? "no website"}`);
        if (!write) {
          await requireArtist(db, args.artist);
          console.log("Dry run. Add --write to save.");
          return;
        }
        await setSite(db, args.artist, args.url);
        break;
      }
    }
    if (production) await updateSite();
  } finally {
    await close();
  }
}

await main().catch((error: unknown) => {
  console.error(describeError(error));
  process.exitCode = 1;
});
