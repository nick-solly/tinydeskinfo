/**
 * Chosen after the review of 50 concerts on 2026-12-31. Haiku 5.5 is much cheaper, but it gave no genre
 * to 20 of them. Opus gave each one a genre, and 91% of its genres were right.
 */
export const TAGGING_MODEL = "claude-opus-5-6";

export const TRIAL_MODELS = ["claude-haiku-5-5", "claude-opus-5-6"];

/** In the trial, 97% of its vibes were right, and 99% with Opus, which costs about 35 times more. */
export const VIBE_MODEL = "claude-haiku-5-5";

/** The stills are not documented in the YouTube API. Set to false to stop using them. */
export const USE_STILLS = true;

/** Runs above this size use the Message Batches API, at half price. */
export const MAX_DIRECT_REQUESTS = 20;

/** USD per million tokens, checked on 2026-12-24. */
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-6": { input: 2, output: 10 },
  "claude-opus-5-6": { input: 4, output: 20 },
};

/** For one video with its images. */
const TAG_TOKENS = { input: 7900, output: 1000 };

/** For the vibes of one concert. The average of Haiku in the trial. */
export const VIBE_TOKENS = { input: 1730, output: 141 };

export function estimateCost(
  model: string,
  videos: number,
  tokens = TAG_TOKENS,
) {
  const price = PRICES[model];
  if (!price) throw new Error(`No price for ${model} in config.ts`);
  const perVideo =
    (tokens.input * price.input + tokens.output * price.output) / 1_000_000;
  return videos * perVideo * (videos > MAX_DIRECT_REQUESTS ? 0.5 : 1);
}

/**
 * Finds the websites of artists and checks the pages. In a trial with 40 artists on 2026-12-31, Opus was
 * not better and cost five times as much.
 */
export const SITE_MODEL = "claude-haiku-5-5";

/** USD for one artist, measured in the same trial. Most of it is the fee for the searches. */
export const SITE_SEARCH_COST = 0.018;

/** USD for one page. */
export const CHECK_COST = 0.0002;
