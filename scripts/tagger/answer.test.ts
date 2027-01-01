import { expect, test } from "vitest";

import { readAnswer, type Answer, type AnswerTag } from "./answer.ts";

function tag(id: string, source: AnswerTag["source"] = "text"): AnswerTag {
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
  const tags = [tag("strings"), tag("cello"), tag("cello"), tag("bass")];
  expect(readAnswer(message({ tags }), "desk").tags).toEqual([
    tag("cello"),
    tag("bass"),
  ]);
});

test("keeps the lead vocals next to backing vocals or a choir", () => {
  const tags = [tag("vocals"), tag("backing-vocals"), tag("choir", "image")];
  expect(readAnswer(message({ tags }), "desk").tags).toEqual(tags);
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
  const answer = message({ type: "compilation", tags: [tag("latin")] });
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
  const tags = ["rock", "latin", "jazz", "blues"].map((id) => tag(id));
  expect(() => readAnswer(message({ tags }), "desk")).toThrow("Too many");
});

test("keeps a genre that the model knows, but only without text evidence", () => {
  const tags = [
    tag("rock", "knowledge"),
    tag("pop", "knowledge"),
    tag("pop", "text"),
  ];
  expect(readAnswer(message({ tags }), "desk").tags).toEqual([
    tag("rock", "knowledge"),
    tag("pop", "text"),
  ]);
});

test("drops an instrument that is only knowledge", () => {
  const tags = [tag("drums", "knowledge"), tag("cello")];
  expect(readAnswer(message({ tags }), "desk").tags).toEqual([tag("cello")]);
});

test("drops known genres above three, and never a genre from the text", () => {
  const tags = [
    tag("rock", "knowledge"),
    tag("pop", "knowledge"),
    tag("jazz"),
    tag("blues"),
  ];
  expect(readAnswer(message({ tags }), "desk").tags).toEqual([
    tag("rock", "knowledge"),
    tag("jazz"),
    tag("blues"),
  ]);
});

test("refuses a tag that is not in the vocabulary", () => {
  expect(() => readAnswer(message({ tags: [tag("kazoo")] }), "desk")).toThrow();
});

test("refuses a vibe, because find-vibes asks for them", () => {
  expect(() => readAnswer(message({ tags: [tag("calm")] }), "desk")).toThrow();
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
    tag("rock"),
    tag("latin"),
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
