import { expect, test } from "vitest";

import {
  formatConcerts,
  formatDate,
  formatDuration,
  formatViews,
} from "./format";

test("formats views", () => {
  expect(formatViews(152_838_263)).toBe("153M views");
  expect(formatViews(1_118_883)).toBe("1.1M views");
  expect(formatViews(1)).toBe("1 view");
});

test("formats the number of concerts", () => {
  expect(formatConcerts(1860)).toBe("1,860 concerts");
  expect(formatConcerts(1)).toBe("1 concert");
});

test("formats the length", () => {
  expect(formatDuration(958)).toBe("15:58");
  expect(formatDuration(65)).toBe("1:05");
  expect(formatDuration(3725)).toBe("1:02:05");
});

test("formats a date", () => {
  expect(formatDate("2026-01-01")).toBe("01-Jan-2026");
  expect(formatDate("2011-09-26")).toBe("26-Sep-2011");
  expect(formatDate("2025-12-31")).toBe("31-Dec-2025");
});
