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
  const answer = message({ type: "clip", tags: [tag("cello")] });
  expect(readAnswer(answer, "home").type).toBe("home");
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

test("drops a genre that has only image evidence, before counting genres", () => {
  expect(
    readAnswer(message({ tags: [tag("hip-hop", "image")] }), "desk").tags,
  ).toEqual([]);
  expect(
    readAnswer(message({ tags: [tag("hip-hop", "text")] }), "desk").tags,
  ).toEqual([tag("hip-hop")]);
  const tags = [
    tag("punk"),
    tag("salsa"),
    tag("jazz"),
    tag("hip-hop", "image"),
  ];
  expect(readAnswer(message({ tags }), "desk").tags).toHaveLength(3);
});

test("a text tag keeps its broad tag, an image tag does not", () => {
  const textBroad = [tag("guitar-family"), tag("electric-guitar", "image")];
  expect(readAnswer(message({ tags: textBroad }), "desk").tags).toEqual(
    textBroad,
  );

  const bothImage = [
    tag("guitar-family", "image"),
    tag("electric-guitar", "image"),
  ];
  expect(readAnswer(message({ tags: bothImage }), "desk").tags).toEqual([
    tag("electric-guitar", "image"),
  ]);

  const imageBroad = [tag("guitar-family", "image"), tag("electric-guitar")];
  expect(readAnswer(message({ tags: imageBroad }), "desk").tags).toEqual([
    tag("electric-guitar"),
  ]);
});

test("accepts only a real day from 2008 to today as a concert date", () => {
  for (const performed_on of ["2011-02-31", "0000-01-01", "2111-11-26"]) {
    expect(
      readAnswer(message({ performed_on }), "archive").performed_on,
    ).toBeNull();
  }
});

test("trims the artist name, and an empty name is null", () => {
  expect(
    readAnswer(message({ artist_name: "  Tom Tom Club " }), "desk").artist_name,
  ).toBe("Tom Tom Club");
  expect(
    readAnswer(message({ artist_name: "   " }), "desk").artist_name,
  ).toBeNull();
});

test("instruments are complete only when an instrument tag is kept", () => {
  expect(
    readAnswer(message({ instruments_complete: true, tags: [] }), "desk")
      .instruments_complete,
  ).toBe(false);
  const imageOnly = [tag("accordion", "image")];
  expect(
    readAnswer(message({ instruments_complete: true, tags: imageOnly }), "desk")
      .instruments_complete,
  ).toBe(false);
  const textTag = [tag("accordion", "text")];
  expect(
    readAnswer(message({ instruments_complete: true, tags: textTag }), "desk")
      .instruments_complete,
  ).toBe(true);
});

test("refuses an answer with a null character, which Postgres cannot store", () => {
  const tags = [{ ...tag("cello"), evidence: "a\u0000b" }];
  expect(() => readAnswer(message({ tags }), "desk")).toThrow(
    "The answer contains a null character",
  );
});

test("refuses a known concert that the model called hidden and gave no tags", () => {
  expect(() => readAnswer(message({ type: "clip" }), "desk")).toThrow(
    "The model called this concert clip and gave no tags",
  );
});

test("accepts a known concert that the model called hidden but tagged", () => {
  const tags = [tag("cello")];
  const answer = readAnswer(message({ type: "clip", tags }), "desk");
  expect(answer).toMatchObject({ type: "desk", tags });
});

test("accepts a concert without tags when the model called it a concert", () => {
  expect(readAnswer(message({ type: "desk" }), "desk").tags).toEqual([]);
});

test("accepts a hidden type without tags when no type is known", () => {
  expect(readAnswer(message({ type: "clip" }), null).type).toBe("clip");
});
