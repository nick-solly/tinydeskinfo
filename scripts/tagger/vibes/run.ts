import { findTag } from "../../../src/lib/vocabulary.ts";
import type { AnswerTag } from "../answer.ts";
import { estimateCost, MAX_DIRECT_REQUESTS, VIBE_TOKENS } from "../config.ts";
import type { ModelReply, ModelRequest } from "../model.ts";
import { fromKey } from "../requests.ts";
import type { Database } from "../store.ts";
import { readVibes } from "./answer.ts";
import { buildVibeParams } from "./prompt.ts";
import {
  clearVibeHash,
  loadVibeConcerts,
  saveVibes,
  vibeHash,
  vibeInput,
  vibeKey,
  type VibeConcert,
} from "./store.ts";

/** A scheduled run cannot keep a batch id for the next day, so it must not need a batch. */
const MAX_SCHEDULED_CONCERTS = MAX_DIRECT_REQUESTS;
const MAX_FAILURE_RATE = 0.1;

export type VibeOptions = {
  model: string;
  /** Without write, nothing is sent to the model or saved. */
  write: boolean;
  /** Ask for every concert again, not only for new and changed ones. */
  all: boolean;
  /** Stop if there is too much work. */
  scheduled: boolean;
};

export type VibeDependencies = {
  db: Database;
  /** Replies from an earlier run that was interrupted. */
  collectPending: () => AsyncIterable<ModelReply>;
  ask: (
    count: number,
    requests: AsyncIterable<ModelRequest>,
  ) => AsyncIterable<ModelReply>;
};

export async function* buildVibeRequests(
  model: string,
  items: VibeConcert[],
): AsyncGenerator<ModelRequest> {
  for (const item of items) {
    yield {
      key: vibeKey(item),
      params: buildVibeParams(model, vibeInput(item)),
    };
  }
}

/** Asks for the vibes of each concert that is new or changed. */
export async function findVibes(
  { db, collectPending, ask }: VibeDependencies,
  options: VibeOptions,
): Promise<{ report: string; ok: boolean }> {
  const saved = new Map<string, AnswerTag[]>();
  const failures = new Map<string, string>();

  async function saveReplies(replies: AsyncIterable<ModelReply>) {
    for await (const { key, message, error } of replies) {
      const { videoId, hash } = fromKey(key);
      let vibes: AnswerTag[];
      try {
        if (!message) throw new Error(error);
        vibes = readVibes(message);
      } catch (problem) {
        failures.set(videoId, String(problem));
        saved.delete(videoId);
        // At once, because the run can stop. With --all, the hash is still current, and no later
        // run would ask for this concert.
        await clearVibeHash(db, videoId);
        continue;
      }
      // A database error stops the run. The batch id then stays in the state file, so the next run
      // saves the same answers and does not pay for them again.
      if (await saveVibes(db, videoId, hash, vibes)) saved.set(videoId, vibes);
      failures.delete(videoId);
    }
  }

  if (options.write) await saveReplies(collectPending());

  const concerts = await loadVibeConcerts(db);
  const work = concerts.filter(
    (item) =>
      item.concert.vibeHash !== vibeHash(item) ||
      (options.all && !saved.has(item.video.id)),
  );
  if (options.scheduled && work.length > MAX_SCHEDULED_CONCERTS) {
    throw new Error(
      `${work.length} concerts need a vibe. The scheduled run allows ${MAX_SCHEDULED_CONCERTS}. Run find-vibes by hand.`,
    );
  }
  if (!options.write) {
    const cost = estimateCost(options.model, work.length, VIBE_TOKENS);
    return {
      ok: true,
      report: [
        "Dry run. Nothing was sent or saved. Add --write to run it.",
        `${work.length} concerts need ${options.model}, for about USD ${cost.toFixed(2)}.`,
      ].join("\n"),
    };
  }

  const send = (items: VibeConcert[]) =>
    saveReplies(ask(items.length, buildVibeRequests(options.model, items)));
  if (work.length > 0) await send(work);
  const again = work.filter(({ video }) => failures.has(video.id));
  if (again.length > 0) await send(again);

  const failed = work.filter(({ video }) => failures.has(video.id));
  const done = concerts.filter(({ video }) => saved.has(video.id));
  const vibesOf = ({ video }: VibeConcert) => saved.get(video.id) ?? [];
  const withVibe = done.filter((item) => vibesOf(item).length > 0);
  const section = (title: string, lines: string[]) =>
    lines.length ? ["", `${title} (${lines.length})`, ...lines.sort()] : [];
  return {
    ok: failed.length <= (done.length + failed.length) * MAX_FAILURE_RATE,
    report: [
      `Saved ${done.length} concerts. ${done.length - withVibe.length} concerts have no vibe, and ${failed.length} failed.`,
      ...section(
        "Failed, the next run tries again",
        failed.map(
          ({ video }) =>
            `${video.id} ${video.title}: ${failures.get(video.id)}`,
        ),
      ),
      ...section(
        "Vibes",
        withVibe.map((item) => {
          const vibes = vibesOf(item).map(
            ({ tag, source, evidence }) =>
              `${findTag(tag)?.label} (${source}: ${evidence})`,
          );
          return `${item.video.id} ${item.video.title}: ${vibes.join(", ")}`;
        }),
      ),
    ].join("\n"),
  };
}
