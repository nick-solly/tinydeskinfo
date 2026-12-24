import { expect, test } from "vitest";

import type { Answer } from "./answer.ts";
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

const answer = (tags: [string, "text" | "image"][]) =>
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

test("writes one line for each model and facet", () => {
  expect(
    formatScores({ m: { a: answer([["jazz", "text"]]) } }, review),
  ).toEqual([
    "m genre: 100% right (1 of 1), 0 missing, 0 right only from images",
    "m instrument: 0% right (0 of 0), 3 missing, 0 right only from images",
  ]);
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
