import { expect, test } from "vitest";

import { buildParams } from "./prompt.ts";

const video = {
  title: "Tom Tom Club: NPR Music Tiny Desk Concert",
  description: "A rare acoustic set.",
  duration: 780,
  publishedAt: new Date("2010-11-01T12:00:00Z"),
};

test("sends the images, the video data and the known type", () => {
  const params = buildParams("claude-haiku-5-5", video, "desk", [
    { name: "still 2", base64: "AAAA" },
  ]);
  const content = JSON.stringify(params.messages[0]?.content);
  expect(content).toContain("Image: still 2");
  expect(content).toContain('"data":"AAAA"');
  expect(content).toContain("Uploaded: 2010-11-01");
  expect(content).toContain("Type: desk (already decided");
  expect(content).toContain("A rare acoustic set.");
});

test("lists the vocabulary in the instructions", () => {
  const { system } = buildParams("claude-haiku-5-5", video, null, []);
  expect(system).toContain("- latin: salsa, cumbia,");
  expect(system).toContain("- drums\n");
});
