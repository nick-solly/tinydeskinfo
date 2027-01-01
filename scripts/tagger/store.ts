import { createHash } from "node:crypto";
import { and, eq, gte, ilike, max, ne, not, notInArray } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { findTag, tagIds } from "../../src/lib/vocabulary.ts";
import * as schema from "../../src/server/db/schema.ts";
import { concerts, concertTags, videos } from "../../src/server/db/schema.ts";
import { isVisible, type Answer } from "./answer.ts";
import { artistFromTitle, typeFromTitle } from "./rules.ts";

export type Database = PostgresJsDatabase<typeof schema>;
export type Concert = typeof concerts.$inferSelect;
export type Video = Pick<
  typeof videos.$inferSelect,
  "id" | "title" | "description" | "duration" | "publishedAt"
>;
export type Candidate = { video: Video; concert: Concert | null };

/** Vibes come from their own job, so the other jobs never delete them. */
const isNoVibe = notInArray(concertTags.tag, tagIds("vibe"));

export function connect(url: string) {
  const client = postgres(url, { prepare: false, max: 4 });
  return { db: drizzle(client, { schema }), close: () => client.end() };
}

/**
 * Changes when YouTube's text or length changes, or when a person or a title rule decides another
 * type, so that the video is tagged again.
 */
export function inputHash(candidate: Candidate) {
  const { title, description, duration } = candidate.video;
  const input = [title, description, duration, decidedType(candidate)];
  return createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex")
    .slice(0, 40);
}

export async function loadCandidates(db: Database): Promise<Candidate[]> {
  return db
    .select({
      video: {
        id: videos.id,
        title: videos.title,
        description: videos.description,
        duration: videos.duration,
        publishedAt: videos.publishedAt,
      },
      concert: concerts,
    })
    .from(videos)
    .leftJoin(concerts, eq(concerts.videoId, videos.id))
    .where(ilike(videos.title, "%tiny desk%"))
    .orderBy(videos.publishedAt);
}

/** Long videos that mention Tiny Desk only in the description. */
export async function loadUnusualTitles(db: Database) {
  return db
    .select({ id: videos.id, title: videos.title })
    .from(videos)
    .where(
      and(
        not(ilike(videos.title, "%tiny desk%")),
        ilike(videos.description, "%tiny desk%"),
        gte(videos.duration, 300),
      ),
    );
}

export async function loadNewestUpdate(db: Database) {
  const [row] = await db.select({ newest: max(videos.updatedAt) }).from(videos);
  return row?.newest ?? null;
}

/** The type that is already decided, by a person or by a title rule. */
export function decidedType({ video, concert }: Candidate) {
  if (concert?.manualFields.includes("type")) return concert.type;
  return typeFromTitle(video.title, video.duration);
}

/** Saves one result. Never changes what a person corrected. */
export async function saveConcert(
  db: Database,
  candidate: Candidate,
  result: { inputHash: string; model: string | null; answer: Answer | null },
) {
  const { video } = candidate;
  const { answer } = result;

  await db.transaction(async (tx) => {
    // Read again: a person may have corrected the concert while the run waited for the model.
    const [existing] = await tx
      .select()
      .from(concerts)
      .where(eq(concerts.videoId, video.id))
      .for("update");
    const decided = decidedType({ video, concert: existing ?? null });
    const type = decided ?? answer?.type;
    if (!type) throw new Error(`No type for ${video.id}`);
    const visible = isVisible(type);

    const values = {
      type,
      typeSource: decided ? ("rule" as const) : ("model" as const),
      artistName: visible
        ? (artistFromTitle(video.title) ?? answer?.artist_name ?? null)
        : null,
      groupSize: visible && answer ? answer.group_size : ("unknown" as const),
      instrumentsComplete: visible && !!answer?.instruments_complete,
      performedOn: answer?.performed_on ?? null,
      inputHash: result.inputHash,
      model: result.model,
      taggedAt: new Date(),
    };
    const kept = new Set(existing?.manualFields);
    if (kept.has("type")) kept.add("typeSource");
    const changes = Object.fromEntries(
      Object.entries(values).filter(([field]) => !kept.has(field)),
    );

    await tx
      .insert(concerts)
      .values({ videoId: video.id, ...values })
      .onConflictDoUpdate({ target: concerts.videoId, set: changes });
    await tx
      .delete(concertTags)
      .where(
        and(
          eq(concertTags.videoId, video.id),
          ne(concertTags.source, "manual"),
          isNoVibe,
        ),
      );
    if (visible && answer?.tags.length) {
      await tx
        .insert(concertTags)
        .values(answer.tags.map((tag) => ({ videoId: video.id, ...tag })));
    }
  });
}

/** A correction changes only a concert that a run or an import has saved. */
export async function requireConcert(
  db: Pick<Database, "select">,
  videoId: string,
) {
  const [concert] = await db
    .select({ manualFields: concerts.manualFields })
    .from(concerts)
    .where(eq(concerts.videoId, videoId))
    .for("update");
  if (!concert) throw new Error(`${videoId} has no concert row`);
  return concert;
}

type ManualFields = Partial<
  Pick<Concert, "type" | "artistName" | "groupSize" | "performedOn">
>;

/** Saves a person's corrections. The concert must exist. */
export async function saveCorrection(
  db: Database,
  videoId: string,
  correction: { fields: ManualFields; accept: string[]; reject: string[] },
) {
  const { fields, accept, reject } = correction;
  await db.transaction(async (tx) => {
    const concert = await requireConcert(tx, videoId);

    const names = Object.keys(fields);
    if (names.length > 0) {
      await tx
        .update(concerts)
        .set({
          ...fields,
          ...(fields.type && { typeSource: "manual" as const }),
          manualFields: [...new Set([...concert.manualFields, ...names])],
        })
        .where(eq(concerts.videoId, videoId));
    }
    for (const [tags, status] of [
      [accept, "accepted"],
      [reject, "rejected"],
    ] as const) {
      for (const tag of tags) {
        await tx
          .insert(concertTags)
          .values({ videoId, tag, source: "manual", status })
          .onConflictDoUpdate({
            target: [concertTags.videoId, concertTags.tag, concertTags.source],
            set: { status },
          });
      }
    }
  });
}

/** What a person may want to check by hand. Each list is sorted by title. */
export async function loadConcertsToCheck(db: Database) {
  const rows = await db
    .select({
      id: videos.id,
      title: videos.title,
      type: concerts.type,
      typeSource: concerts.typeSource,
    })
    .from(concerts)
    .innerJoin(videos, eq(videos.id, concerts.videoId))
    .orderBy(videos.title);
  const tags = await db
    .select({
      videoId: concertTags.videoId,
      tag: concertTags.tag,
      status: concertTags.status,
    })
    .from(concertTags);

  // A rejection by a person also removes the same tag from the model.
  const rejected = new Set(
    tags
      .filter(({ status }) => status === "rejected")
      .map(({ videoId, tag }) => `${videoId}/${tag}`),
  );
  const withGenre = new Set(
    tags
      .filter(
        ({ videoId, tag }) =>
          findTag(tag)?.facet === "genre" && !rejected.has(`${videoId}/${tag}`),
      )
      .map(({ videoId }) => videoId),
  );
  const toItem = ({ id, title, type }: (typeof rows)[number]) => ({
    id,
    title,
    type,
  });
  return {
    typesFromModel: rows
      .filter(({ typeSource }) => typeSource === "model")
      .map(toItem),
    withoutGenre: rows
      .filter(({ id, type }) => isVisible(type) && !withGenre.has(id))
      .map(toItem),
  };
}

/** The sources of genres and instruments that one command can delete for all videos. */
type RemovableSource = "image" | "knowledge";

export async function countTags(db: Database, source: RemovableSource) {
  return db.$count(concertTags, and(eq(concertTags.source, source), isNoVibe));
}

export async function deleteTags(db: Database, source: RemovableSource) {
  await db
    .delete(concertTags)
    .where(and(eq(concertTags.source, source), isNoVibe));
}
