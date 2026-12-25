import type Anthropic from "@anthropic-ai/sdk";
import { beforeEach, expect, test, vi } from "vitest";

import { TRIAL_MODELS } from "./config.ts";
import { askModel, collectBatches } from "./model.ts";
import type { Candidate } from "./store.ts";
import { loadTrial, runTrial } from "./trial.ts";

// In memory, so that a test never touches a real trial in `.tagger/`.
const files = vi.hoisted(() => new Map<string, string>());
vi.mock("./files.ts", () => ({
  readJson: (name: string) => JSON.parse(files.get(name) ?? "null") as unknown,
  writeJson: (name: string, value: unknown) => {
    files.set(name, JSON.stringify(value));
  },
}));
vi.mock("./model.ts", () => ({ askModel: vi.fn(), collectBatches: vi.fn() }));
vi.mock("./images.ts", () => ({ fetchImages: vi.fn() }));

const client = {} as Anthropic;
const ID = "aaaaaaaaaaa";
const candidates: Candidate[] = [
  {
    video: {
      id: ID,
      title: "Artist: Tiny Desk Concert",
      description: "",
      duration: 900,
      publishedAt: new Date("2025-06-01T12:00:00Z"),
    },
    concert: null,
  },
];

async function* replies() {
  const text = JSON.stringify({
    type: "desk",
    artist_name: "Artist",
    performed_on: null,
    group_size: "solo",
    instruments_complete: false,
    tags: [],
  });
  yield {
    key: `${ID}_hash`,
    message: {
      stop_reason: "end_turn",
      content: [{ type: "text", text }],
    } as unknown as Anthropic.Message,
  };
}

function saveAnswers() {
  files.set("trial-sample.json", JSON.stringify([ID]));
  for (const model of TRIAL_MODELS) {
    files.set(`trial-answers-${model}.json`, JSON.stringify({ old: {} }));
  }
}

beforeEach(() => {
  files.clear();
  vi.resetAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.mocked(askModel).mockImplementation(replies);
  vi.mocked(collectBatches).mockImplementation(replies);
});

test("a model with answers is not asked again", async () => {
  saveAnswers();
  await runTrial(client, candidates, false);
  expect(askModel).not.toHaveBeenCalled();
  expect(collectBatches).not.toHaveBeenCalled();
});

test("a waiting batch is collected even when there are old answers", async () => {
  saveAnswers();
  const [model] = TRIAL_MODELS;
  files.set(`trial-batches-${model}.json`, JSON.stringify(["batch-1"]));
  await runTrial(client, candidates, false);
  expect(collectBatches).toHaveBeenCalledTimes(1);
  expect(askModel).not.toHaveBeenCalled();
  expect(files.get(`trial-answers-${model}.json`)).toContain(ID);
  expect(console.log).toHaveBeenCalledWith(
    `${model}: answers for 1 of 1 concerts`,
  );
});

test("--again asks every model again", async () => {
  saveAnswers();
  await runTrial(client, candidates, true);
  expect(askModel).toHaveBeenCalledTimes(TRIAL_MODELS.length);
});

test("old answers are kept when every request failed", async () => {
  saveAnswers();
  vi.mocked(askModel).mockImplementation(async function* () {
    yield { key: `${ID}_hash`, error: "overloaded" };
  });
  await runTrial(client, candidates, true);
  for (const model of TRIAL_MODELS) {
    expect(files.get(`trial-answers-${model}.json`)).toBe('{"old":{}}');
  }
});

test("a new sample with too few concerts is refused", async () => {
  await expect(runTrial(client, candidates, false)).rejects.toThrow(
    "needs 50 concerts, but only 1",
  );
  expect(files.size).toBe(0);
  expect(askModel).not.toHaveBeenCalled();
});

test("scores need answers from every trial model", () => {
  saveAnswers();
  const model = TRIAL_MODELS[1];
  files.delete(`trial-answers-${model}.json`);
  expect(() => loadTrial(candidates)).toThrow(
    `${model} has no answers. Run \`pnpm tagger trial\` first`,
  );
});
