import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { fetchImages } from "./images.ts";

const ID = "abc123";

function reply(status: number, body = "OK") {
  return {
    ok: status >= 200 && status < 300,
    status,
    arrayBuffer: async () => new TextEncoder().encode(body).buffer,
  } as unknown as Response;
}

/** A reply whose body fails to download. */
function brokenBody() {
  return {
    ok: true,
    status: 200,
    arrayBuffer: async () => {
      throw new Error("connection reset");
    },
  } as unknown as Response;
}

/** Answers each file name with its queued replies, then 404. */
function serve(queued: Record<string, Response[]>) {
  const fetchMock = vi.fn(async (url: string) => {
    const file = url.split("/").pop() ?? "";
    return queued[file]?.shift() ?? reply(404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const base64 = (text: string) => Buffer.from(text).toString("base64");

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("a 404 for the largest file falls back to the next size", async () => {
  serve({
    "maxresdefault.jpg": [reply(404)],
    "sddefault.jpg": [reply(200, "THUMB")],
  });
  const images = await fetchImages(ID);
  expect(images).toContainEqual({ name: "thumbnail", base64: base64("THUMB") });
});

test("a 503 is tried again and then works", async () => {
  const fetchMock = serve({
    "maxresdefault.jpg": [reply(503), reply(200, "THUMB")],
  });
  const promise = fetchImages(ID);
  await vi.runAllTimersAsync();
  const images = await promise;
  expect(images).toContainEqual({ name: "thumbnail", base64: base64("THUMB") });
  const thumbnailCalls = fetchMock.mock.calls.filter(([url]) =>
    url.endsWith("maxresdefault.jpg"),
  );
  expect(thumbnailCalls).toHaveLength(2);
});

test("a body that fails to download is downloaded again", async () => {
  serve({
    "maxresdefault.jpg": [brokenBody(), reply(200, "THUMB")],
  });
  const promise = fetchImages(ID);
  await vi.runAllTimersAsync();
  const images = await promise;
  expect(images).toContainEqual({ name: "thumbnail", base64: base64("THUMB") });
});

test("a 429 on every attempt rejects with the status", async () => {
  serve({
    "maxresdefault.jpg": [reply(429), reply(429), reply(429)],
  });
  const promise = fetchImages(ID);
  const assertion = expect(promise).rejects.toThrow("429");
  await vi.runAllTimersAsync();
  await assertion;
});

test("all files missing gives an empty list", async () => {
  serve({});
  const promise = fetchImages(ID);
  await vi.runAllTimersAsync();
  expect(await promise).toEqual([]);
});
