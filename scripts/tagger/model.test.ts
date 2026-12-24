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
afterEach(() => rmSync(`.tagger/${STATE}`, { force: true }));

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

function fakeClient() {
  const sent: string[] = [];
  const messages = {
    create: vi.fn(async () => ({ id: "direct" })),
    batches: {
      create: vi.fn(async (body: { requests: { custom_id: string }[] }) => {
        sent.push(...body.requests.map((request) => request.custom_id));
        return { id: "batch-1" };
      }),
      retrieve: vi.fn(async () => ({ processing_status: "ended" })),
      results: vi.fn(async () =>
        sent.map((custom_id, index) => ({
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
