import { expect, test } from "vitest";

import type { Answer, AnswerTag } from "./answer.ts";
import { toReviewVideos } from "./review.ts";
import { formatScores, scoreModel, type Review } from "./score.ts";
import type { Candidate } from "./store.ts";
import { chooseSample } from "./trial.ts";

function candidates(count: number, title: string, year: number): Candidate[] {
  return Array.from({ length: count }, (_, index) => ({
    video: {
      id: `${title.length}-${year}-${index}`,
      title,
      description: "",
      duration: 900,
      publishedAt: new Date(`${year}-06-01T12:00:00Z`),
    },
    concert: null,
  }));
}

test("the sample has the right mix and is the same every time", () => {
  const all = [
    ...candidates(60, "Artist: NPR Music Tiny Desk Concert", 2012),
    ...candidates(60, "Artist: Tiny Desk (Home) Concert", 2021),
    ...candidates(20, "Artist: Tiny Desk x globalFEST", 2024),
    ...candidates(20, "Tiny Desk Meets globalFEST: One, Two, Three", 2022),
    ...candidates(60, "Artist: Tiny Desk Concert", 2025),
  ];
  const sample = chooseSample(all);
  const count = (text: string) =>
    sample.filter(({ video }) => video.title.includes(text)).length;
  expect(sample).toHaveLength(50);
  expect(count("NPR Music")).toBe(30);
  expect(count("(Home)")).toBe(10);
  expect(count("x globalFEST")).toBe(5);
  expect(count("Meets")).toBe(0);
  expect(chooseSample([...all].reverse())).toEqual(sample);
});

const answer = (tags: [string, AnswerTag["source"]][]) =>
  ({
    tags: tags.map(([tag, source]) => ({ tag, source, evidence: "" })),
  }) as Answer;

const review: Review = {
  a: {
    verdicts: { cello: "right", drums: "wrong", piano: "right", jazz: "right" },
    missing: ["flute"],
  },
};

test("scores right, wrong and missing instruments", () => {
  const answers = {
    a: answer([
      ["cello", "image"],
      ["drums", "text"],
    ]),
  };
  // Piano is right but this model did not give it. Flute was missing from both.
  expect(scoreModel(answers, review, "instrument")).toEqual({
    right: 1,
    wrong: 1,
    missing: 2,
    onlyFromImages: 1,
    rightFromKnowledge: 0,
    wrongFromKnowledge: 0,
  });
});

test("a tag with text and image evidence is not only from images", () => {
  const answers = {
    a: answer([
      ["cello", "image"],
      ["cello", "text"],
    ]),
  };
  expect(scoreModel(answers, review, "instrument")).toMatchObject({
    right: 1,
    onlyFromImages: 0,
  });
});

test("a tag added by hand that the model gives counts only as right", () => {
  const added = { a: { verdicts: {}, missing: ["flute"] } };
  const answers = { a: answer([["flute", "text"]]) };
  expect(scoreModel(answers, added, "instrument")).toMatchObject({
    right: 1,
    missing: 0,
  });
});

test("a verdict counts more than an earlier missing entry", () => {
  const changed = {
    a: { verdicts: { flute: "wrong" as const }, missing: ["flute"] },
  };
  const answers = { a: answer([["flute", "text"]]) };
  expect(scoreModel(answers, changed, "instrument")).toMatchObject({
    right: 0,
    wrong: 1,
    missing: 0,
  });
});

test("a broad tag is not missing when a specific one was given", () => {
  const broad = {
    a: { verdicts: { "guitar-family": "right" as const }, missing: ["keys"] },
  };
  const answers = {
    a: answer([
      ["electric-guitar", "text"],
      ["piano", "text"],
    ]),
  };
  expect(scoreModel(answers, broad, "instrument").missing).toBe(0);
});

test("vocals are missing when the model gave only backing vocals", () => {
  const sung = { a: { verdicts: { vocals: "right" as const }, missing: [] } };
  const answers = { a: answer([["backing-vocals", "text"]]) };
  expect(scoreModel(answers, sung, "instrument").missing).toBe(1);
});

test("names reviewed tags that the vocabulary does not have", () => {
  const old = {
    a: { verdicts: { soul: "right" as const }, missing: ["punk", "flute"] },
  };
  expect(formatScores({}, old)).toEqual([
    "Ignored in the review, because the vocabulary does not have them: soul, punk",
  ]);
});

test("a video without an answer from the model is not scored", () => {
  expect(scoreModel({}, review, "instrument")).toEqual({
    right: 0,
    wrong: 0,
    missing: 0,
    onlyFromImages: 0,
    rightFromKnowledge: 0,
    wrongFromKnowledge: 0,
  });
});

test("counts right and wrong genres that come from knowledge", () => {
  const genres = {
    a: {
      verdicts: { rock: "right" as const, pop: "wrong" as const },
      missing: ["blues"],
    },
  };
  const answers = {
    a: answer([
      ["rock", "knowledge"],
      ["pop", "knowledge"],
      ["blues", "text"],
    ]),
  };
  expect(scoreModel(answers, genres, "genre")).toMatchObject({
    right: 2,
    wrong: 1,
    rightFromKnowledge: 1,
    wrongFromKnowledge: 1,
  });
});

test("writes the number of answers, then one line for each facet", () => {
  const two = { ...review, b: { verdicts: {}, missing: ["flute"] } };
  const answers = {
    a: answer([
      ["jazz", "text"],
      ["cello", "text"],
      ["piano", "text"],
      ["drums", "text"],
    ]),
  };
  expect(formatScores({ m: answers }, two)).toEqual([
    "m: answers for 1 of 2 reviewed concerts",
    "m genre: 100.0% right (1 of 1), 0 missing, 0 right and 0 wrong from knowledge",
    "m instrument: 66.7% right (2 of 3), 1 missing, 0 right only from images",
  ]);
});

test("scores each vibe, and counts the concerts without one", () => {
  const vibes: Review = {
    a: { verdicts: { calm: "right", tender: "wrong" }, missing: [] },
    b: { verdicts: { calm: "wrong" }, missing: ["dreamy"] },
  };
  const answers = {
    a: answer([
      ["calm", "text"],
      ["tender", "knowledge"],
    ]),
    b: answer([["calm", "knowledge"]]),
    // Nothing to click on the page, so this concert is not in the review.
    c: answer([]),
  };
  expect(formatScores({ m: answers }, vibes, ["vibe"])).toEqual([
    "m: answers for 2 of 2 reviewed concerts",
    "m vibe: 33.3% right (1 of 3), 1 missing, 0 right and 2 wrong from knowledge",
    "m: 1 of 3 answers have no vibe",
    "m calm: 1 right, 1 wrong, 0 missing",
    "m tender: 0 right, 1 wrong, 0 missing",
    "m dreamy: 0 right, 0 wrong, 1 missing",
  ]);
});

test("counts the vibes without a verdict, also of concerts that are not in the review", () => {
  const vibes: Review = {
    a: { verdicts: { calm: "right" }, missing: ["dreamy"] },
  };
  const answers = {
    a: answer([
      ["calm", "text"],
      // Added by hand before the model gave it, so it counts as right.
      ["dreamy", "text"],
      ["tender", "text"],
    ]),
    b: answer([["calm", "text"]]),
  };
  expect(formatScores({ m: answers }, vibes, ["vibe"])).toContain(
    "m: 2 vibes have no verdict yet",
  );
});

test("the review page mixes the tags of both models without model names", () => {
  const [candidate] = candidates(1, "Artist: Tiny Desk Concert", 2025);
  const { id } = candidate!.video;
  const videos = toReviewVideos([candidate!], {
    "claude-haiku-5-5": { [id]: answer([["cello", "image"]]) },
    "claude-opus-5-6": {
      [id]: answer([
        ["cello", "text"],
        ["banjo", "text"],
      ]),
    },
  });
  expect(videos[0]?.tags).toEqual([
    { id: "banjo", evidence: ["text: "] },
    { id: "cello", evidence: ["image: ", "text: "] },
  ]);
  expect(JSON.stringify(videos)).not.toContain("claude");
});
