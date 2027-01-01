import { expect, test } from "vitest";

import type { AnswerTag } from "../answer.ts";
import { readVibes } from "./answer.ts";
import { buildVibeParams } from "./prompt.ts";

const vibe = (tag: string, source: AnswerTag["source"] = "text") => ({
  tag,
  source,
  evidence: "evidence",
});

function message(vibes: AnswerTag[], stop_reason = "end_turn") {
  return {
    stop_reason,
    content: [{ type: "text", text: JSON.stringify({ vibes }) }],
  } as Parameters<typeof readVibes>[0];
}

test("keeps at most two vibes from the text or from knowledge", () => {
  const vibes = [vibe("calm"), vibe("tender", "knowledge")];
  expect(readVibes(message(vibes))).toEqual(vibes);
  expect(readVibes(message([]))).toEqual([]);
});

test("keeps only the text if a vibe has both sources", () => {
  const vibes = [
    vibe("calm", "knowledge"),
    vibe("calm"),
    vibe("calm"),
    vibe("tender"),
  ];
  expect(readVibes(message(vibes))).toEqual([vibe("calm"), vibe("tender")]);
  const textFirst = [vibe("calm"), vibe("calm", "knowledge")];
  expect(readVibes(message(textFirst))).toEqual([vibe("calm")]);
});

test("refuses more than two vibes", () => {
  const vibes = ["calm", "tender", "dreamy"].map((id) => vibe(id));
  expect(() => readVibes(message(vibes))).toThrow(
    "Too many vibes: calm, tender, dreamy",
  );
});

test("refuses other tags and sources, and an answer that stopped early", () => {
  expect(() => readVibes(message([vibe("jazz")]))).toThrow();
  expect(() => readVibes(message([vibe("calm", "image")]))).toThrow();
  expect(() => readVibes(message([], "max_tokens"))).toThrow("max_tokens");
});

test("cuts long evidence to 200 characters", () => {
  const long = { ...vibe("calm"), evidence: "x".repeat(300) };
  expect(readVibes(message([long]))[0]?.evidence).toHaveLength(200);
});

const concert = {
  title: "PJ: Tiny Desk (Home) Concert",
  artistName: "PJ",
  description: "A hushed set.",
};

test("sends the title, the artist and the description, and no image", () => {
  const { messages } = buildVibeParams("claude-haiku-5-5", concert);
  expect(messages[0]?.content).toBe(
    [
      "Title: PJ: Tiny Desk (Home) Concert",
      "Artist: PJ",
      "",
      "<description>",
      "A hushed set.",
      "</description>",
    ].join("\n"),
  );
  const unknown = buildVibeParams("claude-haiku-5-5", {
    ...concert,
    artistName: null,
  });
  expect(unknown.messages[0]?.content).toContain("Artist: not known");
});

test("lists the vibes in the instructions, and no genre", () => {
  const { system, output_config } = buildVibeParams(
    "claude-haiku-5-5",
    concert,
  );
  expect(system).toContain("- calm (gentle, peaceful, meditative)");
  expect(system).not.toContain("- jazz");
  expect(output_config?.effort).toBe("low");
  expect(output_config?.format?.type).toBe("json_schema");
});
