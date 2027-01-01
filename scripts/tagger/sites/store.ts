import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";

import {
  artistSites,
  concerts,
  videos,
  VISIBLE_TYPES,
} from "../../../src/server/db/schema.ts";
import type { Database } from "../store.ts";
import type { Artist } from "./answer.ts";

export type Site = Artist & {
  url: string;
  isShown: boolean;
  source: "model" | "manual";
};

/** The artist and their newest visible concert. */
const ARTIST = {
  name: concerts.artistName,
  title: videos.title,
  description: videos.description,
};
const isVisible = and(
  inArray(concerts.type, [...VISIBLE_TYPES]),
  isNotNull(concerts.artistName),
);

/** The artists of visible concerts that have no row yet, each of them once. */
export async function loadArtistsToSearch(db: Database): Promise<Artist[]> {
  const rows = await db
    .selectDistinctOn([concerts.artistName], ARTIST)
    .from(concerts)
    .innerJoin(videos, eq(videos.id, concerts.videoId))
    .leftJoin(artistSites, eq(artistSites.artistName, concerts.artistName))
    .where(and(isVisible, isNull(artistSites.artistName)))
    .orderBy(concerts.artistName, desc(videos.publishedAt));
  return rows.map((row) => ({ ...row, name: row.name! }));
}

/** Every link of an artist with a visible concert, also the links that are not shown. */
export async function loadSites(db: Database): Promise<Site[]> {
  const rows = await db
    .selectDistinctOn([concerts.artistName], {
      ...ARTIST,
      url: artistSites.url,
      isShown: artistSites.isShown,
      source: artistSites.source,
    })
    .from(concerts)
    .innerJoin(videos, eq(videos.id, concerts.videoId))
    .innerJoin(artistSites, eq(artistSites.artistName, concerts.artistName))
    .where(and(isVisible, isNotNull(artistSites.url)))
    .orderBy(concerts.artistName, desc(videos.publishedAt));
  return rows.map((row) => ({ ...row, name: row.name!, url: row.url! }));
}

/** Saves the result of a search. A person can have set the link in the meantime, and then it stays. */
export async function saveSearch(
  db: Database,
  name: string,
  result: {
    url: string | null;
    isShown: boolean;
    note: string;
    isChecked: boolean;
  },
) {
  const { url, isShown, note, isChecked } = result;
  const now = new Date();
  await db
    .insert(artistSites)
    .values({
      artistName: name,
      url,
      isShown,
      source: "model",
      note,
      searchedAt: now,
      checkedAt: isChecked ? now : null,
    })
    .onConflictDoNothing();
}

/** Saves page checks, all or none. It never changes a link that a person set in the meantime. */
export async function saveChecks(
  db: Database,
  checks: { name: string; url: string; isShown: boolean; note: string }[],
) {
  const checkedAt = new Date();
  await db.transaction(async (tx) => {
    for (const { name, url, isShown, note } of checks) {
      const isSameLink = and(
        eq(artistSites.artistName, name),
        eq(artistSites.url, url),
      );
      await tx
        .update(artistSites)
        .set({ isShown, note, checkedAt })
        .where(and(isSameLink, eq(artistSites.source, "model")));
      await tx
        .update(artistSites)
        .set({ checkedAt })
        .where(and(isSameLink, eq(artistSites.source, "manual")));
    }
  });
}

export async function requireArtist(db: Database, name: string) {
  const count = await db.$count(concerts, eq(concerts.artistName, name));
  if (count === 0) {
    throw new Error(
      `No concert has the artist "${name}". Use the name as the site shows it.`,
    );
  }
}

/** Saves the decision of a person: this link, or no link. */
export async function setSite(db: Database, name: string, url: string | null) {
  await requireArtist(db, name);
  const values = {
    url,
    isShown: url !== null,
    source: "manual" as const,
    note: null,
    searchedAt: new Date(),
    checkedAt: null,
  };
  await db
    .insert(artistSites)
    .values({ artistName: name, ...values })
    .onConflictDoUpdate({ target: artistSites.artistName, set: values });
}
