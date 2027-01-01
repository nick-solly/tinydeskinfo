import { createHash } from "node:crypto";
import { and, eq, inArray, ne } from "drizzle-orm";

import { tagIds } from "../../../src/lib/vocabulary.ts";
import { concerts, concertTags } from "../../../src/server/db/schema.ts";
import { isVisible, type AnswerTag } from "../answer.ts";
import {
  loadCandidates,
  type Candidate,
  type Concert,
  type Database,
} from "../store.ts";
import type { VibeInput } from "./prompt.ts";

export type VibeConcert = Candidate & { concert: Concert };

/** The concerts that visitors can see. */
export async function loadVibeConcerts(db: Database): Promise<VibeConcert[]> {
  return onlyVisible(await loadCandidates(db));
}

export function onlyVisible(candidates: Candidate[]): VibeConcert[] {
  return candidates.filter(
    (item): item is VibeConcert =>
      item.concert !== null && isVisible(item.concert.type),
  );
}

export function vibeInput({ video, concert }: VibeConcert): VibeInput {
  const { title, description } = video;
  return { title, artistName: concert.artistName, description };
}

/** Changes when the model would see something else, so that the concert is asked again. */
export function vibeHash(item: VibeConcert) {
  const { title, artistName, description } = vibeInput(item);
  return createHash("sha256")
    .update(JSON.stringify([title, artistName, description]))
    .digest("hex")
    .slice(0, 40);
}

/** The key of a request. `fromKey` in requests.ts reads it. */
export const vibeKey = (item: VibeConcert) =>
  `${item.video.id}_${vibeHash(item)}`;

/** So that the next run asks again. The vibes stay. */
export async function clearVibeHash(db: Database, videoId: string) {
  await db
    .update(concerts)
    .set({ vibeHash: null })
    .where(eq(concerts.videoId, videoId));
}

/**
 * Replaces the vibes from the model. Never changes what a person decided. Returns false if the
 * concert is gone.
 */
export async function saveVibes(
  db: Database,
  videoId: string,
  hash: string,
  vibes: AnswerTag[],
) {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(concerts)
      .set({ vibeHash: hash })
      .where(eq(concerts.videoId, videoId))
      .returning({ videoId: concerts.videoId });
    // YouTube can remove a video while the run waits for the model.
    if (updated.length === 0) return false;
    await tx
      .delete(concertTags)
      .where(
        and(
          eq(concertTags.videoId, videoId),
          ne(concertTags.source, "manual"),
          inArray(concertTags.tag, tagIds("vibe")),
        ),
      );
    if (vibes.length > 0) {
      await tx
        .insert(concertTags)
        .values(vibes.map((vibe) => ({ videoId, ...vibe })));
    }
    return true;
  });
}
