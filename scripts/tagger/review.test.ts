import { once } from "node:events";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";

import { createReviewServer } from "./review.ts";
import type { Candidate } from "./store.ts";
import { VIBE_TRIAL } from "./vibes/trial.ts";

// In memory, so that a test never touches a real review in `.tagger/`.
const files = vi.hoisted(() => new Map<string, string>());
vi.mock("./files.ts", () => ({
  readJson: (name: string) => JSON.parse(files.get(name) ?? "null") as unknown,
  writeJson: (name: string, value: unknown) => {
    files.set(name, JSON.stringify(value));
  },
}));

const sample: Candidate[] = ["video-a", "video-b"].map((id) => ({
  video: {
    id,
    title: "Artist: Tiny Desk Concert",
    description: "",
    duration: 900,
    publishedAt: new Date("2025-06-01T12:00:00Z"),
  },
  concert: null,
}));
const server = createReviewServer(sample, {
  "claude-haiku-5-5": {},
  "claude-opus-5-6": {},
});
let port = 0;
let url = "";

beforeAll(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  ({ port } = server.address() as AddressInfo);
  url = `http://127.0.0.1:${port}`;
});
afterAll(() => {
  server.close();
});

const entryA = { verdicts: { cello: "right" }, missing: [] };
const entryB = { verdicts: { jazz: "wrong" }, missing: ["flute"] };
const savedReview = () =>
  JSON.parse(files.get("review.json") ?? "null") as unknown;

beforeEach(() => {
  files.clear();
  files.set("review.json", JSON.stringify({ "video-b": entryB }));
});

function save(id: string, headers: Record<string, string> = { Origin: url }) {
  return fetch(`${url}/save`, {
    method: "POST",
    headers,
    body: JSON.stringify({ id, answer: entryA }),
  });
}

/** `fetch` does not allow the Host header to be set. */
function statusFor(path: string, method: string, host: string) {
  return new Promise<number | undefined>((resolve, reject) => {
    const headers = { Host: host, Origin: `http://${host}` };
    request({ host: "127.0.0.1", port, path, method, headers }, (response) => {
      response.resume();
      resolve(response.statusCode);
    })
      .on("error", reject)
      .end(
        method === "POST"
          ? JSON.stringify({ id: "video-a", answer: entryA })
          : undefined,
      );
  });
}

test("saving one video keeps the entries of the others", async () => {
  expect((await save("video-a")).status).toBe(200);
  expect(savedReview()).toEqual({ "video-a": entryA, "video-b": entryB });
});

test("a video that is not in the sample is refused", async () => {
  expect((await save("video-x")).status).toBe(400);
  expect(savedReview()).toEqual({ "video-b": entryB });
});

test("a request for another host name is refused", async () => {
  for (const path of ["/", "/data"]) {
    expect(await statusFor(path, "GET", `evil.example:${port}`)).toBe(403);
  }
  expect(await statusFor("/save", "POST", `evil.example:${port}`)).toBe(403);
  expect(savedReview()).toEqual({ "video-b": entryB });
  expect(await statusFor("/data", "GET", `localhost:${port}`)).toBe(200);
});

test("a save from another website, or without an origin, is refused", async () => {
  expect((await save("video-a", {})).status).toBe(403);
  expect(
    (await save("video-a", { Origin: "http://evil.example" })).status,
  ).toBe(403);
  expect(savedReview()).toEqual({ "video-b": entryB });
});

test("the review of the vibes has its own file, and offers only vibes", async () => {
  const vibes = createReviewServer(sample, {}, VIBE_TRIAL);
  vibes.listen(0, "127.0.0.1");
  await once(vibes, "listening");
  try {
    const address = `http://127.0.0.1:${(vibes.address() as AddressInfo).port}`;
    const { vocabulary } = (await (await fetch(`${address}/data`)).json()) as {
      vocabulary: { facet: string }[];
    };
    expect(new Set(vocabulary.map(({ facet }) => facet))).toEqual(
      new Set(["vibe"]),
    );
    await fetch(`${address}/save`, {
      method: "POST",
      headers: { Origin: address },
      body: JSON.stringify({ id: "video-a", answer: entryA }),
    });
    expect(savedReview()).toEqual({ "video-b": entryB });
    expect(JSON.parse(files.get("vibe-review.json") ?? "null")).toEqual({
      "video-a": entryA,
    });
  } finally {
    vibes.close();
  }
});

test("the data is not cached and has no model names", async () => {
  const response = await fetch(`${url}/data`);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.text()).not.toContain("claude");
});
