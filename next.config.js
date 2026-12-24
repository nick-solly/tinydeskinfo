/**
 * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially useful
 * for Docker builds.
 */
await import("./src/env.js");

/** @type {import("next").NextConfig} */
const config = {
  // Security updates come from `pnpm audit`, not from reminders in `next dev` and `next build`.
  experimental: { agentUpgrade: false },
};

export default config;
