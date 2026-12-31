/**
 * Chosen after the review of 50 concerts on 2026-12-31. Haiku 5.5 is much cheaper, but it gave no genre
 * to 20 of them. Opus gave each one a genre, and 91% of its genres were right.
 */
export const TAGGING_MODEL = "claude-opus-5-6";

export const TRIAL_MODELS = ["claude-haiku-5-5", "claude-opus-5-6"];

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

const INPUT_TOKENS = 7900;
const OUTPUT_TOKENS = 1000;

export function estimateCost(model: string, videos: number) {
  const price = PRICES[model];
  if (!price) throw new Error(`No price for ${model} in config.ts`);
  const perVideo =
    (INPUT_TOKENS * price.input + OUTPUT_TOKENS * price.output) / 1_000_000;
  return videos * perVideo * (videos > MAX_DIRECT_REQUESTS ? 0.5 : 1);
}
