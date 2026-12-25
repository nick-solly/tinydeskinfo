import { expect, test } from "vitest";

import { isListTooShort } from "./limits.ts";

test.each([
  [3088, 3103, false],
  [90, 100, false],
  [89, 100, true],
  [0, 3103, true],
  [0, 0, false],
])("%i videos returned with %i stored: too short is %s", (a, b, expected) => {
  expect(isListTooShort(a, b)).toBe(expected);
});
