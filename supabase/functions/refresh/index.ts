// Follow this setup guide to integrate the Deno language server with your editor:
// https://deno.land/manual/getting_started/setup_your_environment
// This enables autocomplete, go to definition, etc.

// Setup type definitions for built-in Supabase Runtime APIs
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import google from "@googleapis/youtube";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { videos } from "db/schema.ts";
import { saveVideos } from "./save.ts";
import { fetchVideos } from "./youtube.ts";

const connectionString = Deno.env.get("DATABASE_URL")!;

Deno.serve(async (req) => {
  console.log("Step 1 - Authenticating");

  const googleApiKey = Deno.env.get("GOOGLE_API_KEY");

  if (!googleApiKey) {
    return new Response(JSON.stringify({ error: "Missing GOOGLE_API_KEY" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const youtube = google.youtube({
    version: "v3",
    auth: googleApiKey,
  });

  const client = postgres(connectionString, { prepare: false });
  try {
    return await refresh(youtube, drizzle(client));
  } finally {
    await client.end();
  }
});

async function refresh(
  youtube: google.youtube_v3.Youtube,
  db: PostgresJsDatabase,
) {
  console.log("Step 2 - Fetch Videos");

  const stored = await db.select({ id: videos.id }).from(videos);
  const refreshedAt = new Date();
  const rows = await fetchVideos(
    youtube,
    stored.map(({ id }) => id),
    refreshedAt,
  );

  console.log("Step 3 - Save Data");

  const result = await saveVideos(db, rows, refreshedAt);

  if (result.tooShort) {
    const error = `YouTube returned ${rows.length} videos, but ${result.stored} are stored. Nothing was changed.`;
    console.error(error);
    return new Response(JSON.stringify({ error }), {
      status: 502,
      headers: { "Content-Type": "application/json" },
    });
  }
  console.log(`       - deleted ${result.deleted} videos`);

  console.log("Step 4 - Revalidate Cache");

  const revalidateUrl = Deno.env.get("REVALIDATE_URL");
  const revalidateSecret = Deno.env.get("REVALIDATE_SECRET");

  if (revalidateUrl && revalidateSecret) {
    const revalidateResp = await fetch(revalidateUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${revalidateSecret}` },
    });
    if (!revalidateResp.ok) {
      console.error(
        `Revalidate failed: ${revalidateResp.status} ${await revalidateResp.text()}`,
      );
    }
  } else {
    console.warn("REVALIDATE_URL or REVALIDATE_SECRET not set — skipping");
  }

  console.log("Done");

  return new Response("SUCCESS", {
    headers: { "Content-Type": "application/json" },
  });
}
