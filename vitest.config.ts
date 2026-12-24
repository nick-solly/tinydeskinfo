import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "~": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["{src,scripts,supabase}/**/*.test.ts"],
    // The database tests share one database.
    fileParallelism: false,
  },
});
