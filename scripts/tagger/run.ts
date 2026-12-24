import { isVisible, readAnswer, type Answer } from "./answer.ts";
import { estimateCost, MAX_DIRECT_REQUESTS } from "./config.ts";
import type { ModelReply, ModelRequest } from "./model.ts";
import { buildRequests, fromKey, type FetchImages } from "./requests.ts";
import {
  decidedType,
  inputHash,
  loadCandidates,
  loadConcertsToCheck,
  loadNewestUpdate,
  loadUnusualTitles,
  saveConcert,
  type Candidate,
  type Database,
} from "./store.ts";

/** A scheduled run cannot keep a batch id for the next day, so it must not need a batch. */
const MAX_SCHEDULED_VIDEOS = MAX_DIRECT_REQUESTS;
const MAX_DATA_AGE_MS = 2 * 24 * 60 * 60 * 1000;
const MAX_FAILURE_RATE = 0.1;

export type RunOptions = {
  model: string;
  /** Without write, nothing is sent to the model or saved. */
  write: boolean;
  /** Tag every candidate again, not only new and changed ones. */
  all: boolean;
  /** Stop if the data is old or if there is too much work. */
  scheduled: boolean;
};

export type RunDependencies = {
  db: Database;
  fetchImages: FetchImages;
  /** Replies from an earlier run that was interrupted. */
  collectPending: () => AsyncIterable<ModelReply>;
  ask: (
    count: number,
    requests: AsyncIterable<ModelRequest>,
  ) => AsyncIterable<ModelReply>;
};

export async function runTagger(
  { db, fetchImages, collectPending, ask }: RunDependencies,
  options: RunOptions,
): Promise<{ report: string; ok: boolean }> {
  if (options.scheduled) await assertDataIsFresh(db);

  const saved = new Map<string, string>();
  const failures = new Map<string, string>();

  async function saveReplies(
    candidates: Candidate[],
    replies: AsyncIterable<ModelReply>,
  ) {
    const byId = new Map(candidates.map((item) => [item.video.id, item]));
    for await (const { key, message, error } of replies) {
      const { videoId, hash } = fromKey(key);
      const candidate = byId.get(videoId);
      if (!candidate) continue;
      const decided = decidedType(candidate);
      let answer: Answer;
      try {
        if (!message) throw new Error(error);
        answer = readAnswer(message, decided);
      } catch (problem) {
        failures.set(videoId, String(problem));
        continue;
      }
      // A database error stops the run. The batch id then stays in the state file, so the next run
      // saves the same answers and does not pay for them again.
      await saveConcert(db, candidate, {
        inputHash: hash,
        model: message.model,
        answer,
      });
      saved.set(videoId, candidate.video.title);
      failures.delete(videoId);
    }
  }

  if (options.write) {
    await saveReplies(await loadCandidates(db), collectPending());
  }

  const candidates = await loadCandidates(db);
  const work = candidates.filter(
    (candidate) =>
      failures.has(candidate.video.id) ||
      candidate.concert?.inputHash !== inputHash(candidate) ||
      (options.all && !saved.has(candidate.video.id)),
  );
  const needsModel = (candidate: Candidate) => {
    const type = decidedType(candidate);
    return type === null || isVisible(type);
  };
  const forModel = work.filter(needsModel);
  const rulesOnly = work.filter((candidate) => !needsModel(candidate));

  if (options.scheduled && forModel.length > MAX_SCHEDULED_VIDEOS) {
    throw new Error(
      `${forModel.length} videos need the model. The scheduled run allows ${MAX_SCHEDULED_VIDEOS}. Run the tagger by hand.`,
    );
  }

  if (!options.write) {
    const cost = estimateCost(options.model, forModel.length).toFixed(2);
    return {
      ok: true,
      report: [
        "Dry run. Nothing was sent or saved. Add --write to run it.",
        `${candidates.length} videos have "tiny desk" in the title.`,
        `${rulesOnly.length} need only the title rules.`,
        `${forModel.length} need ${options.model}, for about USD ${cost}.`,
      ].join("\n"),
    };
  }

  for (const candidate of rulesOnly) {
    await saveConcert(db, candidate, {
      inputHash: inputHash(candidate),
      model: null,
      answer: null,
    });
    saved.set(candidate.video.id, candidate.video.title);
  }

  const send = (items: Candidate[]) =>
    saveReplies(
      items,
      ask(
        items.length,
        buildRequests(options.model, items, fetchImages, (videoId, error) =>
          failures.set(videoId, String(error)),
        ),
      ),
    );
  if (forModel.length > 0) await send(forModel);
  const again = forModel.filter(({ video }) => failures.has(video.id));
  if (again.length > 0) await send(again);

  const failed = forModel.filter(({ video }) => failures.has(video.id));
  const toCheck = await loadConcertsToCheck(db);
  // A scheduled report is read every day, so it lists only the videos of this run.
  const listed = ({ id }: { id: string }) =>
    !options.scheduled || saved.has(id);
  const section = (title: string, lines: string[]) =>
    lines.length ? ["", `${title} (${lines.length})`, ...lines] : [];
  return {
    ok: failed.length <= (saved.size + failed.length) * MAX_FAILURE_RATE,
    report: [
      `Saved ${saved.size} videos. ${failed.length} failed.`,
      ...section(
        "Failed",
        failed.map(
          ({ video }) =>
            `${video.id} ${video.title}: ${failures.get(video.id)}`,
        ),
      ),
      ...section(
        "Types that the model decided",
        toCheck.typesFromModel
          .filter(listed)
          .sort((a, b) => a.type.localeCompare(b.type))
          .map(({ id, type, title }) => `${id} ${type}: ${title}`),
      ),
      ...section(
        "Concerts without a genre",
        toCheck.withoutGenre
          .filter(listed)
          .map(({ id, title }) => `${id} ${title}`),
      ),
      ...section(
        "Not tagged: long videos that mention Tiny Desk only in the description",
        (await loadUnusualTitles(db)).map(({ id, title }) => `${id} ${title}`),
      ),
    ].join("\n"),
  };
}

async function assertDataIsFresh(db: Database) {
  const newest = await loadNewestUpdate(db);
  if (!newest || Date.now() - newest.getTime() > MAX_DATA_AGE_MS) {
    throw new Error(
      `The newest video data is from ${newest?.toISOString() ?? "never"}. Check the refresh function.`,
    );
  }
}
