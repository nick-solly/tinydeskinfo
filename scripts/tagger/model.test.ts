import type Anthropic from "@anthropic-ai/sdk";
import { rmSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";

import { readJson } from "./files.ts";
import {
  askModel,
  collectBatches,
  type ModelReply,
  type ModelRequest,
} from "./model.ts";

const STATE = "test-batches.json";
afterEach(() => {
  rmSync(`.tagger/${STATE}`, { force: true });
  vi.useRealTimers();
});

async function collect(replies: AsyncIterable<ModelReply>) {
  const all: ModelReply[] = [];
  for await (const reply of replies) all.push(reply);
  return all;
}

async function* requests(count: number): AsyncGenerator<ModelRequest> {
  for (let i = 0; i < count; i++) {
    yield {
      key: `key-${i}`,
      params: { model: "m", max_tokens: 1, messages: [] },
    };
  }
}

/** Each request is about 70 bytes, so 300 bytes gives batches of four or five. */
const SMALL_BATCHES = 300;

type FakeOptions = {
  /** Statuses that batch retrieve returns in turn. Then "ended". */
  statuses?: string[];
  /** The batches.create call with this number (1-based) rejects. */
  failCreateAt?: number;
};

function fakeClient(options: FakeOptions = {}) {
  const batches = new Map<string, string[]>();
  const statuses = [...(options.statuses ?? [])];
  let creates = 0;
  const messages = {
    create: vi.fn(async () => ({ id: "direct" })),
    batches: {
      create: vi.fn(
        async (
          body: { requests: { custom_id: string }[] },
          _options?: { maxRetries?: number },
        ) => {
          creates += 1;
          if (creates === options.failCreateAt) {
            throw new Error("socket hang up");
          }
          const id = `batch-${batches.size + 1}`;
          batches.set(
            id,
            body.requests.map((request) => request.custom_id),
          );
          return { id };
        },
      ),
      retrieve: vi.fn(async () => ({
        processing_status: statuses.shift() ?? "ended",
      })),
      results: vi.fn(async (id: string) =>
        (batches.get(id) ?? []).map((custom_id, index) => ({
          custom_id,
          result:
            index === 0
              ? {
                  type: "errored",
                  error: { error: { message: "bad schema" } },
                }
              : { type: "succeeded", message: { id: "batched" } },
        })),
      ),
    },
  };
  return { client: { messages } as unknown as Anthropic, messages };
}

test("a small run uses normal requests", async () => {
  const { client, messages } = fakeClient();
  const replies = await collect(askModel(client, STATE, 2, requests(2)));
  expect(replies.map((reply) => reply.key)).toEqual(["key-0", "key-1"]);
  expect(messages.batches.create).not.toHaveBeenCalled();
});

test("a failed request does not stop the others", async () => {
  const { client, messages } = fakeClient();
  messages.create.mockRejectedValueOnce(new Error("overloaded"));
  const replies = await collect(askModel(client, STATE, 2, requests(2)));
  expect(replies[0]?.error).toContain("overloaded");
  expect(replies[1]?.message).toBeDefined();
});

test("a large run uses a batch and forgets it after the last reply", async () => {
  const { client, messages } = fakeClient();
  const replies = await collect(askModel(client, STATE, 21, requests(21)));
  expect(replies).toHaveLength(21);
  expect(replies[0]?.error).toBe("The request errored: bad schema");
  expect(messages.create).not.toHaveBeenCalled();
  expect(readJson(STATE)).toEqual([]);
});

test("an interrupted run can collect its batch later", async () => {
  const { client } = fakeClient();
  await askModel(client, STATE, 21, requests(21)).next();
  expect(readJson(STATE)).toEqual(["batch-1"]);
  const replies = await collect(collectBatches(client, STATE));
  expect(replies).toHaveLength(21);
});

test("a large run split into several batches replies once per request", async () => {
  const { client, messages } = fakeClient();
  const replies = await collect(
    askModel(client, STATE, 21, requests(21), SMALL_BATCHES),
  );
  expect(messages.batches.create.mock.calls.length).toBeGreaterThan(1);
  const keys = replies.map((reply) => reply.key).sort();
  expect(keys).toEqual(Array.from({ length: 21 }, (_, i) => `key-${i}`).sort());
  expect(readJson(STATE)).toEqual([]);
});

test("stopping after the first reply keeps every batch id", async () => {
  const { client } = fakeClient();
  await askModel(client, STATE, 21, requests(21), SMALL_BATCHES).next();
  const ids = readJson<string[]>(STATE) ?? [];
  expect(ids.length).toBeGreaterThan(1);
  const replies = await collect(collectBatches(client, STATE));
  expect(replies).toHaveLength(21);
});

test("a batch still in progress is waited for", async () => {
  vi.useFakeTimers();
  const { client, messages } = fakeClient({
    statuses: ["in_progress", "in_progress"],
  });
  const pending = collect(askModel(client, STATE, 21, requests(21)));
  await vi.advanceTimersByTimeAsync(60_000);
  const replies = await pending;
  expect(messages.batches.retrieve).toHaveBeenCalledTimes(3);
  expect(replies).toHaveLength(21);
});

test("a failed batch send says it may have been accepted and keeps earlier ids", async () => {
  const { client, messages } = fakeClient({ failCreateAt: 2 });
  await expect(
    askModel(client, STATE, 21, requests(21), SMALL_BATCHES).next(),
  ).rejects.toThrow(
    /may still have been accepted.*--all again.*"All batches are sent" was already shown, leave out --all.*sent before this one: 1, with \d+ of 21 videos/,
  );
  expect(messages.batches.create).toHaveBeenCalledTimes(2);
  for (const [, options] of messages.batches.create.mock.calls) {
    expect(options).toEqual({ maxRetries: 0 });
  }
  expect(readJson(STATE)).toEqual(["batch-1"]);
});

test("results that cannot be read name the file that holds the batch id", async () => {
  const { client, messages } = fakeClient();
  messages.batches.results.mockRejectedValueOnce(new Error("No results_url"));
  await expect(
    askModel(client, STATE, 21, requests(21)).next(),
  ).rejects.toThrow(`remove "batch-1" from .tagger/${STATE}`);
  expect(readJson(STATE)).toEqual(["batch-1"]);
});

test("all results are read before the first reply, because a slow reader loses the connection", async () => {
  const { client, messages } = fakeClient();
  let read = 0;
  messages.batches.results.mockImplementationOnce(async function* () {
    for (let index = 0; index < 21; index++) {
      read += 1;
      yield {
        custom_id: `key-${index}`,
        result: { type: "succeeded", message: { id: "batched" } },
      };
    }
  } as never);
  await askModel(client, STATE, 21, requests(21)).next();
  expect(read).toBe(21);
});
