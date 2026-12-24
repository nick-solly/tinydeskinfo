import { createHash } from "node:crypto";
import { and, eq, gte, ilike, inArray, max, not } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";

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

export function connect(url: string) {
  const client = postgres(url, { prepare: false, max: 4 });
  return { db: drizzle(client, { schema }), close: () => client.end() };
}

/** Changes when YouTube's text or length changes, so that the video is tagged again. */
export function inputHash(video: Video) {
  return createHash("sha256")
    .update(JSON.stringify([video.title, video.description, video.duration]))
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
  const decided = decidedType(candidate);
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

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ manualFields: concerts.manualFields })
      .from(concerts)
      .where(eq(concerts.videoId, video.id))
      .for("update");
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
          inArray(concertTags.source, ["text", "image"]),
        ),
      );
    if (visible && answer?.tags.length) {
      await tx
        .insert(concertTags)
        .values(answer.tags.map((tag) => ({ videoId: video.id, ...tag })));
    }
  });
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
    const [concert] = await tx
      .select({ manualFields: concerts.manualFields })
      .from(concerts)
      .where(eq(concerts.videoId, videoId))
      .for("update");
    if (!concert) throw new Error(`${videoId} has no concert row`);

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

export async function countImageTags(db: Database) {
  return db.$count(concertTags, eq(concertTags.source, "image"));
}

export async function deleteImageTags(db: Database) {
  await db.delete(concertTags).where(eq(concertTags.source, "image"));
}
