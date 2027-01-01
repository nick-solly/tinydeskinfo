/**
 * Fills an empty local database with sample concerts for the browser tests. Run it before
 * `pnpm build`, because the build reads the concerts.
 */
import postgres from "postgres";

import { isLocalDatabase } from "../scripts/tagger/safety.ts";
import { TAGS } from "../src/lib/vocabulary.ts";

const COUNT = 120;
const DAY = 24 * 60 * 60 * 1000;
const FIRST_DATE = Date.parse("2026-06-01T12:00:00Z");

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL");
if (!isLocalDatabase(url)) {
  throw new Error("DATABASE_URL must be a local database");
}

const genres = TAGS.filter(({ facet }) => facet === "genre");
const instruments = TAGS.filter(({ facet }) => facet === "instrument");

/** Every tag is used, so that the filter panel is as long as on the real site. */
function tagsFor(index: number) {
  const ids = [
    genres[index % genres.length]?.id,
    ...[0, 1, 2, 3].map(
      (step) => instruments[(index * 4 + step) % instruments.length]?.id,
    ),
    index % 2 === 0 ? "rock" : undefined,
  ];
  return [...new Set(ids)].filter((id) => id !== undefined);
}

const samples = Array.from({ length: COUNT }, (_, index) => {
  const number = String(index + 1).padStart(4, "0");
  return {
    id: `sample-${number}`,
    title: `Sample ${number}: Tiny Desk Concert`,
    // Long enough to make the concert window scroll.
    description: "A line of the description.\n".repeat(60),
    publishedAt: new Date(FIRST_DATE - index * 20 * DAY),
    tags: tagsFor(index),
  };
});

const sql = postgres(url);
try {
  await sql.begin(async (tx) => {
    for (const { id, title, description, publishedAt, tags } of samples) {
      await tx`
        INSERT INTO tinydeskinfo_video (id, title, description, published_at, view_count, duration)
        VALUES (${id}, ${title}, ${description}, ${publishedAt}, 123456, 1234)
      `;
      await tx`
        INSERT INTO tinydeskinfo_concert (video_id, type, type_source, input_hash, tagged_at)
        VALUES (${id}, 'desk', 'rule', 'sample', now())
      `;
      for (const tag of tags) {
        await tx`
          INSERT INTO tinydeskinfo_concert_tag (video_id, tag, source)
          VALUES (${id}, ${tag}, 'manual')
        `;
      }
    }
  });
  console.log(`Added ${COUNT} sample concerts`);
} finally {
  await sql.end();
}
