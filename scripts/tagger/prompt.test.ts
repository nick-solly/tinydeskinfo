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
  expect(system).toContain("- latin (");
  expect(system).toContain("- strings: violin, viola,");
  expect(system).toContain("- drums\n");
});

test("says when there are no images", () => {
  const none = JSON.stringify(
    buildParams("claude-haiku-5-5", video, null, []).messages[0]?.content,
  );
  expect(none).toContain("Images: none");

  const withImage = JSON.stringify(
    buildParams("claude-haiku-5-5", video, null, [
      { name: "thumbnail", base64: "AAAA" },
    ]).messages[0]?.content,
  );
  expect(withImage).not.toContain("Images: none");
});

test("asks for a low effort answer in a JSON schema format", () => {
  const { output_config } = buildParams("claude-haiku-5-5", video, null, []);
  expect(output_config?.effort).toBe("low");
  expect(output_config?.format?.type).toBe("json_schema");
});
