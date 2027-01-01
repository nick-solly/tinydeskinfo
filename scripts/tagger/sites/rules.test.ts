import { expect, test } from "vitest";

import {
  hidesTooMany,
  isPublicAddress,
  isSameSite,
  isShownAfter,
} from "./rules.ts";

test.each([
  // result, a link that is not shown, a link that visitors see
  ["yes", true, true],
  ["no", false, false],
  ["unclear", false, true],
  ["refused", false, true],
  ["failed", false, false],
] as const)("after %s", (result, hidden, shown) => {
  expect(isShownAfter({ result }, false)).toBe(hidden);
  expect(isShownAfter({ result }, true)).toBe(shown);
});

test("stops when more than a fifth of the links would be hidden", () => {
  expect(hidesTooMany(20, 100)).toBe(false);
  expect(hidesTooMany(21, 100)).toBe(true);
  expect(hidesTooMany(0, 0)).toBe(false);
});

test.each([
  ["https://www.agnesobel.com/", true],
  ["http://a-wamusic.com", true],
  ["https://björk.com/", true],
  ["https://www.shame.world/tour?x=1", true],
  ["javascript:alert(1)", false],
  ["ftp://example.com/", false],
  ["www.agnesobel.com", false],
  ["http://localhost:3000/", false],
  ["http://printer.local/", false],
  ["http://127.0.0.1/", false],
  ["http://2130706433/", false],
  ["http://[::1]/", false],
  ["https://agnesobel.com@example.com/", false],
  ["", false],
])("isPublicAddress(%s) is %s", (address, expected) => {
  expect(isPublicAddress(address)).toBe(expected);
});

test.each([
  ["http://example.com", "https://www.example.com/home", true],
  ["https://example.com", "https://shop.example.com/", true],
  ["https://example.com", "https://notexample.com/", false],
  ["http://www.liambaileymusic.co.uk", "https://dagathomo.team/", false],
])("isSameSite(%s, %s) is %s", (a, b, expected) => {
  expect(isSameSite(a, b)).toBe(expected);
});
