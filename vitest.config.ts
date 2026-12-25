import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "~": fileURLToPath(new URL("./src", import.meta.url)),
      // The Edge Function imports the schema as "db/", as its deno.json maps it.
      db: fileURLToPath(new URL("./src/server/db", import.meta.url)),
    },
  },
  test: {
    include: ["{src,scripts,supabase}/**/*.test.ts"],
    // The database tests share one database.
    fileParallelism: false,
  },
});
