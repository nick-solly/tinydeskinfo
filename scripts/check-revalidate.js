/**
 * Checks that /api/revalidate puts new videos on the home page. Run `pnpm build` first. Adds a row
 * to the database, so it accepts only a local one.
 */
import { spawn } from "node:child_process";
import postgres from "postgres";

const PORT = 3100;
const ORIGIN = `http://localhost:${PORT}`;

const { DATABASE_URL, REVALIDATE_SECRET } = process.env;
if (!DATABASE_URL || !REVALIDATE_SECRET) {
  throw new Error("Set DATABASE_URL and REVALIDATE_SECRET");
}
if (!["localhost", "127.0.0.1"].includes(new URL(DATABASE_URL).hostname)) {
  throw new Error("DATABASE_URL must be a local database");
}

const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "--port", String(PORT)],
  { stdio: "inherit" },
);
const sql = postgres(DATABASE_URL);

async function waitForServer() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error("The server stopped");
    try {
      await fetch(ORIGIN);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw new Error("The server did not start in 30 seconds");
}

/** @param {string} title */
async function homePageShows(title) {
  const response = await fetch(ORIGIN);
  if (!response.ok) throw new Error(`Home page returned ${response.status}`);
  return (await response.text()).includes(title);
}

try {
  await waitForServer();

  const id = String(Date.now()).slice(-11);
  const title = `Added after the build ${id}: Tiny Desk Concert`;
  await sql`
    INSERT INTO tinydeskinfo_video (id, title, published_at)
    VALUES (${id}, ${title}, now())
  `;
  await sql`
    INSERT INTO tinydeskinfo_concert (video_id, type, type_source, input_hash, tagged_at)
    VALUES (${id}, 'desk', 'rule', 'sample', now())
  `;

  if (await homePageShows(title)) {
    throw new Error("The home page is not cached: it reads the database");
  }

  const response = await fetch(`${ORIGIN}/api/revalidate`, {
    method: "POST",
    headers: { Authorization: `Bearer ${REVALIDATE_SECRET}` },
  });
  if (!response.ok) {
    throw new Error(`/api/revalidate returned ${response.status}`);
  }

  if (!(await homePageShows(title))) {
    throw new Error("The home page is still old after /api/revalidate");
  }

  console.log("OK: the home page shows the new video after /api/revalidate");
} finally {
  server.kill();
  await sql.end();
}
