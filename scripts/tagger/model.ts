import type Anthropic from "@anthropic-ai/sdk";

import { MAX_DIRECT_REQUESTS } from "./config.ts";
import { readJson, writeJson } from "./files.ts";

export type ModelRequest = {
  /** Comes back with the reply. Letters, digits, "_" and "-", 64 characters at most. */
  key: string;
  params: Anthropic.MessageCreateParamsNonStreaming;
};

export type ModelReply = {
  key: string;
  message?: Anthropic.Message;
  error?: string;
};

/** The limit is 256 MB. This leaves room and keeps memory use low. */
const MAX_BATCH_BYTES = 100_000_000;
const POLL_MS = 30_000;

/** Sends requests and gives back replies in any order. */
export async function* askModel(
  client: Anthropic,
  /** Batch ids go to this file, so an interrupted run does not pay twice. */
  stateFile: string,
  count: number,
  requests: AsyncIterable<ModelRequest>,
  maxBatchBytes = MAX_BATCH_BYTES,
): AsyncGenerator<ModelReply> {
  if (count <= MAX_DIRECT_REQUESTS) {
    for await (const { key, params } of requests) {
      try {
        yield { key, message: await client.messages.create(params) };
      } catch (error) {
        yield { key, error: String(error) };
      }
    }
    return;
  }

  let batch: ModelRequest[] = [];
  let bytes = 0;
  for await (const request of requests) {
    const size = JSON.stringify(request).length;
    if (batch.length > 0 && bytes + size > maxBatchBytes) {
      await submit(client, stateFile, batch);
      batch = [];
      bytes = 0;
    }
    batch.push(request);
    bytes += size;
  }
  if (batch.length > 0) await submit(client, stateFile, batch);

  yield* collectBatches(client, stateFile);
}

async function submit(
  client: Anthropic,
  stateFile: string,
  requests: ModelRequest[],
) {
  let id: string;
  try {
    // No retries: the SDK would repeat a send that may already have created a paid batch.
    ({ id } = await client.messages.batches.create(
      {
        requests: requests.map(({ key, params }) => ({
          custom_id: key,
          params,
        })),
      },
      { maxRetries: 0 },
    ));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Sending a batch failed: ${message}. It may still have been accepted. Before you run this again, look for it in the Claude Console. If it is there, add its id to the list in .tagger/${stateFile}, for example ["msgbatch_123"].`,
      { cause: error },
    );
  }
  // First show the id, in case the file cannot be written.
  console.log(`Sent batch ${id} with ${requests.length} videos`);
  writeJson(stateFile, [...(readJson<string[]>(stateFile) ?? []), id]);
}

/** Waits for every batch in the state file. A batch leaves the file after its last reply is used. */
export async function* collectBatches(
  client: Anthropic,
  stateFile: string,
): AsyncGenerator<ModelReply> {
  for (const id of readJson<string[]>(stateFile) ?? []) {
    while (
      (await client.messages.batches.retrieve(id)).processing_status !== "ended"
    ) {
      console.log(`Waiting for batch ${id}`);
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
    for await (const {
      custom_id,
      result,
    } of await client.messages.batches.results(id)) {
      if (result.type === "succeeded") {
        yield { key: custom_id, message: result.message };
      } else {
        const detail =
          result.type === "errored" ? `: ${result.error.error.message}` : "";
        yield { key: custom_id, error: `The request ${result.type}${detail}` };
      }
    }
    const left = (readJson<string[]>(stateFile) ?? []).filter((x) => x !== id);
    writeJson(stateFile, left);
  }
}
