import { expect, test } from "vitest";

import { readAnswer, type Answer, type AnswerTag } from "./answer.ts";

function tag(id: string, source: "text" | "image" = "text"): AnswerTag {
  return { tag: id, source, evidence: "evidence" };
}

function message(answer: Partial<Answer>, stop_reason = "end_turn") {
  const text = JSON.stringify({
    type: "desk",
    artist_name: "Tom Tom Club",
    performed_on: null,
    group_size: "large",
    instruments_complete: false,
    tags: [],
    ...answer,
  });
  return {
    stop_reason,
    content: [{ type: "text", text, citations: null }],
  } as Parameters<typeof readAnswer>[0];
}

test("keeps valid tags", () => {
  const tags = [tag("accordion", "image"), tag("washboard", "image")];
  expect(readAnswer(message({ tags }), "desk").tags).toEqual(tags);
});

test("removes repeated tags, and a broad tag next to its specific tag", () => {
  const tags = [tag("latin"), tag("cumbia"), tag("cumbia"), tag("bass")];
  expect(readAnswer(message({ tags }), "desk").tags).toEqual([
    tag("cumbia"),
    tag("bass"),
  ]);
});

test("cuts long evidence to 200 characters", () => {
  const tags = [{ ...tag("cello"), evidence: "x".repeat(300) }];
  const answer = readAnswer(message({ tags }), "desk");
  expect(answer.tags[0]?.evidence).toHaveLength(200);
});

test("a type from a rule replaces the type from the model", () => {
  expect(readAnswer(message({ type: "clip" }), "home").type).toBe("home");
});

test("a type that visitors cannot see has no tags", () => {
  const answer = message({ type: "compilation", tags: [tag("cumbia")] });
  expect(readAnswer(answer, null).tags).toEqual([]);
});

test("keeps the concert date only for archive videos", () => {
  const answer = message({ performed_on: "2011-11-26" });
  expect(readAnswer(answer, "archive").performed_on).toBe("2011-11-26");
  expect(readAnswer(answer, "desk").performed_on).toBeNull();
  const invalid = message({ performed_on: "November 2011" });
  expect(readAnswer(invalid, "archive").performed_on).toBeNull();
});

test("refuses more than three broad genres", () => {
  const tags = ["punk", "salsa", "jazz", "blues"].map((id) => tag(id));
  expect(() => readAnswer(message({ tags }), "desk")).toThrow("Too many");
});

test("refuses a tag that is not in the vocabulary", () => {
  expect(() => readAnswer(message({ tags: [tag("kazoo")] }), "desk")).toThrow();
});

test.each(["refusal", "max_tokens", "schema_enforcement_failed"])(
  "refuses an answer that stopped with %s",
  (reason) => {
    expect(() => readAnswer(message({}, reason), "desk")).toThrow(reason);
  },
);
