import { expect, test } from "vitest";

import { parseCommand } from "./args.ts";

const NO_CHANGE = { write: false, production: false };

test.each([
  [[], { command: "help" }],
  [["--help"], { command: "help" }],
  [["-h"], { command: "help" }],
  [["run", "--help"], { command: "help" }],
  [
    ["run", "--write", "--production", "--all", "--scheduled"],
    {
      command: "run",
      write: true,
      production: true,
      all: true,
      scheduled: true,
    },
  ],
  [["trial", "--again"], { command: "trial", again: true, vibes: false }],
  [["trial", "--vibes"], { command: "trial", again: false, vibes: true }],
  [["review"], { command: "review", vibes: false }],
  [["review", "--vibes"], { command: "review", vibes: true }],
  [
    ["find-vibes", "--write", "--all"],
    {
      command: "find-vibes",
      write: true,
      production: false,
      all: true,
      scheduled: false,
    },
  ],
  [
    ["import-review", "review.json", "--vibes"],
    {
      command: "import-review",
      file: "review.json",
      vibes: true,
      ...NO_CHANGE,
    },
  ],
  [
    ["import-review", "review.json", "--write"],
    {
      command: "import-review",
      file: "review.json",
      vibes: false,
      write: true,
      production: false,
    },
  ],
  [
    [
      "correct",
      "abc12345678",
      "--type=desk",
      "--artist",
      "Moby",
      "--size",
      "duo",
      "--performed-on",
      "2020-02-29",
      "--add",
      "piano",
      "--add",
      "jazz",
      "--reject",
      "drums",
    ],
    {
      command: "correct",
      videoId: "abc12345678",
      ...NO_CHANGE,
      correction: {
        fields: {
          type: "desk",
          artistName: "Moby",
          groupSize: "duo",
          performedOn: "2020-02-29",
        },
        accept: ["piano", "jazz"],
        reject: ["drums"],
      },
    },
  ],
  [["delete-image-tags"], { command: "delete-image-tags", ...NO_CHANGE }],
  [
    ["find-sites", "--scheduled"],
    { command: "find-sites", ...NO_CHANGE, scheduled: true },
  ],
  [["check-sites"], { command: "check-sites", ...NO_CHANGE }],
  [
    ["set-site", "Agnes Obel", "--url", "https://www.agnesobel.com/"],
    {
      command: "set-site",
      artist: "Agnes Obel",
      url: "https://www.agnesobel.com/",
      ...NO_CHANGE,
    },
  ],
  [
    ["set-site", "Dark Meat", "--none"],
    { command: "set-site", artist: "Dark Meat", url: null, ...NO_CHANGE },
  ],
  [
    ["delete-knowledge-tags"],
    { command: "delete-knowledge-tags", ...NO_CHANGE },
  ],
])("reads %j", (argv, expected) => {
  expect(parseCommand(argv)).toEqual(expected);
});

test('reads an id that starts with "-" after "--"', () => {
  expect(
    parseCommand(["correct", "--type", "clip", "--", "-abc1234567"]),
  ).toMatchObject({ videoId: "-abc1234567" });
});

const correct = (...options: string[]) => ["correct", "abc", ...options];

test.each([
  [["nothing"], "Unknown command: nothing"],
  [["constructor"], "Unknown command: constructor"],
  [["run", "--unknown"], "Unknown option '--unknown'"],
  [
    ["delete-image-tags", "abc", "--write"],
    'delete-image-tags takes no argument, but got "abc". It always works on all videos.',
  ],
  [["run", "--vibes"], "run does not accept --vibes"],
  [
    ["find-vibes", "abc"],
    'find-vibes takes no argument, but got "abc". It always works on all concerts.',
  ],
  [["run", "abc"], 'run takes no argument, but got "abc"'],
  [["trial", "abc"], 'trial takes no argument, but got "abc"'],
  [["review", "abc"], 'review takes no argument, but got "abc"'],
  [
    ["import-review", "a.json", "b.json"],
    'import-review takes one argument, but also got "b.json"',
  ],
  [correct("def"), 'correct takes one argument, but also got "def"'],
  [["import-review"], "import-review needs the review file"],
  [["correct", "--type", "desk"], "correct needs the video id"],
  [["trial", "--write"], "trial does not accept --write"],
  [["review", "--production"], "review does not accept --production"],
  [["run", "--type", "desk"], "run does not accept --type"],
  [["import-review", "a.json", "--all"], "import-review does not accept --all"],
  [correct("--again"), "correct does not accept --again"],
  [
    ["delete-image-tags", "--add", "piano"],
    "delete-image-tags does not accept --add",
  ],
  [correct(), "Nothing to correct"],
  [correct("--write"), "Nothing to correct"],
  [correct("--artist", " "), "--artist must not be empty"],
  [correct("--type", "gig"), "--type must be one of"],
  [correct("--type", ""), "--type must be one of"],
  [correct("--size", "big"), "--size must be one of"],
  [correct("--performed-on", "2021-02-29"), "--performed-on must be"],
  [correct("--performed-on", "1 May 2020"), "--performed-on must be"],
  [correct("--performed-on", ""), "--performed-on must be"],
  [correct("--add", "kazoo-9"), "Not in the vocabulary: kazoo-9"],
  [
    correct("--add", "piano", "--reject", "piano"),
    "In both --add and --reject: piano",
  ],
])("refuses %j", (argv, message) => {
  expect(() => parseCommand(argv)).toThrow(message);
});

test("completes an address that a browser would read as a page of our own site", () => {
  expect(
    parseCommand(["set-site", "Moby", "--url", "https:/moby.com"]),
  ).toMatchObject({ url: "https://moby.com/" });
});

test("gives one line when an option value looks like an option", () => {
  expect(() => parseCommand(correct("--artist", "-M-"))).toThrow(
    /^[^\n]*ambiguous[^\n]*$/,
  );
});

test.each([
  [["set-site", "Moby"], "either --url <address> or --none"],
  [
    ["set-site", "Moby", "--none", "--url", "https://moby.com"],
    "either --url <address> or --none",
  ],
  [["set-site", "Moby", "--url", "moby.com"], "must be a full address"],
  [["set-site", "--none"], "needs the name of the artist"],
  [["find-sites", "Moby"], "It always works on all artists"],
  [["check-sites", "--scheduled"], "does not accept --scheduled"],
])("refuses %j", (argv, message) => {
  expect(() => parseCommand(argv)).toThrow(message);
});
