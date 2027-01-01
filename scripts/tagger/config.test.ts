import { expect, test } from "vitest";

import { estimateCost, VIBE_TOKENS } from "./config.ts";

test.each([
  { videos: 20, expected: 0.0258 },
  { videos: 21, expected: 0.013545 },
])(
  "estimates claude-haiku-5-5 cost for $videos videos",
  ({ videos, expected }) => {
    expect(estimateCost("claude-haiku-5-5", videos)).toBeCloseTo(expected, 6);
  },
);

test("estimates a shorter question", () => {
  expect(estimateCost("claude-opus-5-6", 20, VIBE_TOKENS)).toBeCloseTo(
    0.1948,
    6,
  );
});

test("throws for a model with no price, naming the model", () => {
  expect(() => estimateCost("claude-unknown-1", 1)).toThrow("claude-unknown-1");
});
