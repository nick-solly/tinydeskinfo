import { parseArgs } from "node:util";

import { findTag } from "../../src/lib/vocabulary.ts";
import {
  CONCERT_TYPES,
  GROUP_SIZES,
  type ConcertType,
  type GroupSize,
} from "../../src/server/db/schema.ts";
import { isDate } from "./answer.ts";
import { fullAddress, isPublicAddress } from "./sites/rules.ts";

const OPTIONS = {
  help: { type: "boolean", short: "h" },
  write: { type: "boolean" },
  production: { type: "boolean" },
  all: { type: "boolean" },
  scheduled: { type: "boolean" },
  again: { type: "boolean" },
  vibes: { type: "boolean" },
  type: { type: "string" },
  artist: { type: "string" },
  size: { type: "string" },
  "performed-on": { type: "string" },
  add: { type: "string", multiple: true },
  reject: { type: "string", multiple: true },
  url: { type: "string" },
  none: { type: "boolean" },
} as const;

type Option = keyof typeof OPTIONS;

type Rules = {
  options: Option[];
  /** The one argument that the command needs. A command without this takes none. */
  argument?: string;
  /** Added to the error about an argument that the command does not take. */
  note?: string;
};

const ALL_VIDEOS = ". It always works on all videos.";
const ALL_CONCERTS = ". It always works on all concerts.";
const ALL_ARTISTS = ". It always works on all artists.";
const SAVE: Option[] = ["write", "production"];

const COMMANDS = {
  run: { options: [...SAVE, "all", "scheduled"], note: ALL_VIDEOS },
  trial: { options: ["again", "vibes"] },
  review: { options: ["vibes"] },
  "import-review": { options: [...SAVE, "vibes"], argument: "the review file" },
  correct: {
    options: [
      ...SAVE,
      "type",
      "artist",
      "size",
      "performed-on",
      "add",
      "reject",
    ],
    argument: "the video id",
  },
  "delete-image-tags": { options: SAVE, note: ALL_VIDEOS },
  "delete-knowledge-tags": { options: SAVE, note: ALL_VIDEOS },
  "find-vibes": {
    options: [...SAVE, "all", "scheduled"],
    note: ALL_CONCERTS,
  },
  "find-sites": { options: [...SAVE, "scheduled"], note: ALL_ARTISTS },
  "check-sites": { options: SAVE, note: ALL_ARTISTS },
  "set-site": {
    options: [...SAVE, "url", "none"],
    argument: "the name of the artist",
  },
} satisfies Record<string, Rules>;

type CommandName = keyof typeof COMMANDS;

const isCommand = (name: string): name is CommandName =>
  Object.hasOwn(COMMANDS, name);

function parse(argv: string[]) {
  try {
    return parseArgs({
      args: argv,
      allowPositionals: true,
      options: OPTIONS,
    });
  } catch (error) {
    // Some messages of parseArgs have several lines.
    throw new Error((error as Error).message.replaceAll("\n", " "));
  }
}

function oneOf<T extends string>(
  name: string,
  value: string,
  allowed: readonly T[],
): T {
  const found = allowed.find((item) => item === value);
  if (!found) throw new Error(`--${name} must be one of ${allowed.join(", ")}`);
  return found;
}

function realDay(value: string) {
  if (!isDate(value)) {
    throw new Error(
      "--performed-on must be a real day as YYYY-MM-DD, from 2008-01-01 to today",
    );
  }
  return value;
}

function buildCorrection(values: ReturnType<typeof parse>["values"]) {
  const { type, artist, size, add = [], reject = [] } = values;
  const performedOn = values["performed-on"];
  if (artist !== undefined && !artist.trim()) {
    throw new Error("--artist must not be empty");
  }
  const unknown = [...add, ...reject].filter((tag) => !findTag(tag));
  if (unknown.length) {
    throw new Error(`Not in the vocabulary: ${unknown.join(", ")}`);
  }
  const both = add.filter((tag) => reject.includes(tag));
  if (both.length) {
    throw new Error(`In both --add and --reject: ${both.join(", ")}`);
  }
  const fields = {
    ...(type !== undefined && {
      type: oneOf<ConcertType>("type", type, CONCERT_TYPES),
    }),
    ...(artist !== undefined && { artistName: artist.trim() }),
    ...(size !== undefined && {
      groupSize: oneOf<GroupSize>("size", size, GROUP_SIZES),
    }),
    ...(performedOn !== undefined && { performedOn: realDay(performedOn) }),
  };
  if (!Object.keys(fields).length && !add.length && !reject.length) {
    throw new Error(
      "Nothing to correct. Give --type, --artist, --size, --performed-on, --add or --reject.",
    );
  }
  return { fields, accept: add, reject };
}

/** The address, or null for "no website". */
function readSite({ url, none }: ReturnType<typeof parse>["values"]) {
  if ((url === undefined) === (none === undefined)) {
    throw new Error("set-site needs either --url <address> or --none");
  }
  if (url === undefined) return null;
  if (!isPublicAddress(url)) {
    throw new Error(
      "--url must be a full address, such as https://example.com",
    );
  }
  return fullAddress(url);
}

/**
 * Reads and checks the command line. It touches no database, network or environment variable, so a
 * mistake costs nothing.
 */
export function parseCommand(argv: string[]) {
  const { values, positionals } = parse(argv);
  const [command, ...rest] = positionals;
  if (values.help || command === undefined) {
    return { command: "help" as const };
  }
  if (!isCommand(command)) {
    throw new Error(
      `Unknown command: ${command}. Run \`pnpm tagger\` to see the commands.`,
    );
  }

  const rules: Rules = COMMANDS[command];
  const refused = (Object.keys(values) as Option[]).find(
    (option) => !rules.options.includes(option),
  );
  if (refused) throw new Error(`${command} does not accept --${refused}`);
  const [argument, extra] = rules.argument ? rest : [undefined, ...rest];
  if (extra !== undefined) {
    throw new Error(
      rules.argument
        ? `${command} takes one argument, but also got "${extra}"`
        : `${command} takes no argument, but got "${extra}"${rules.note ?? ""}`,
    );
  }
  if (rules.argument && !argument) {
    throw new Error(`${command} needs ${rules.argument}`);
  }

  const { write = false, production = false, vibes = false } = values;
  switch (command) {
    case "run":
    case "find-vibes": {
      const { all = false, scheduled = false } = values;
      return { command, write, production, all, scheduled };
    }
    case "trial":
      return { command, again: values.again ?? false, vibes };
    case "review":
      return { command, vibes };
    case "import-review":
      return { command, file: argument!, vibes, write, production };
    case "correct":
      return {
        command,
        videoId: argument!,
        correction: buildCorrection(values),
        write,
        production,
      };
    case "find-sites":
      return {
        command,
        write,
        production,
        scheduled: values.scheduled ?? false,
      };
    case "set-site":
      return {
        command,
        artist: argument!,
        url: readSite(values),
        write,
        production,
      };
    case "check-sites":
    case "delete-image-tags":
    case "delete-knowledge-tags":
      return { command, write, production };
  }
}
