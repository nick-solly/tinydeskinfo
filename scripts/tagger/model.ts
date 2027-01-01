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
  const sent = { batches: 0, videos: 0 };
  const send = async () => {
    await submit(client, stateFile, batch, sent, count);
    sent.batches += 1;
    sent.videos += batch.length;
  };
  for await (const request of requests) {
    const size = JSON.stringify(request).length;
    if (batch.length > 0 && bytes + size > maxBatchBytes) {
      await send();
      batch = [];
      bytes = 0;
    }
    batch.push(request);
    bytes += size;
  }
  if (batch.length > 0) await send();
  if (sent.batches > 0) {
    console.log(
      `All batches are sent (${sent.batches}). You can stop now and continue later.`,
    );
  }

  yield* collectBatches(client, stateFile);
}

async function submit(
  client: Anthropic,
  stateFile: string,
  requests: ModelRequest[],
  /** What this run sent before this batch. */
  sent: { batches: number; videos: number },
  count: number,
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
      `Sending a batch failed: ${message}. It may still have been accepted. Before you run this again, look for it in the Claude Console. If it is there, add its id to the list in .tagger/${stateFile}, for example ["msgbatch_123"]. Then run the same command again with the same options. After \`--all\`, that means --all again: without it, videos that were not sent keep their old tags. But if "All batches are sent" was already shown, leave out --all, or you pay for the saved videos again. Batches sent before this one: ${sent.batches}, with ${sent.videos} of ${count} videos.`,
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
    // First read everything: the server closes the connection after about a minute, and the caller
    // saves each reply to the database before it asks for the next one.
    const results: Anthropic.Messages.MessageBatchIndividualResponse[] = [];
    try {
      for await (const line of await client.messages.batches.results(id)) {
        results.push(line);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `The results of batch ${id} cannot be read: ${message}. Anthropic deletes results after some time. If these are deleted, remove "${id}" from .tagger/${stateFile}, and the run can continue. It then sends the videos of this batch again if they are new or changed. If the batch came from \`--all\` or \`--again\`, use that option again.`,
        { cause: error },
      );
    }
    for (const { custom_id, result } of results) {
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
