import type Anthropic from "@anthropic-ai/sdk";
import { expect, test } from "vitest";

import { cut, describeArtist } from "./answer.ts";
import { buildJudge, readVerdict } from "./judge.ts";
import { buildSearch, readSearch } from "./search.ts";

const ARTIST = {
  name: "Agnes Obel",
  title: "Agnes Obel: Tiny Desk Concert",
  description: "A Danish singer.",
};

type Reply = Pick<Anthropic.Message, "stop_reason" | "content">;

const RESULTS = { type: "web_search_tool_result", content: [] };
const FAILED = {
  type: "web_search_tool_result",
  content: { type: "web_search_tool_result_error", error_code: "unavailable" },
};

function reply(
  answer: unknown,
  before: unknown[] = [RESULTS],
  stop_reason = "end_turn",
) {
  const text = typeof answer === "string" ? answer : JSON.stringify(answer);
  return {
    stop_reason,
    content: [...before, { type: "text", text }],
  } as Reply;
}

test("the search knows which artist is meant", () => {
  const { messages, tools } = buildSearch("claude-haiku-5-5", ARTIST);
  expect(messages[0]?.content).toContain("Artist: Agnes Obel");
  expect(messages[0]?.content).toContain("A Danish singer.");
  expect(tools).toMatchObject([{ name: "web_search", max_uses: 3 }]);
});

test("reads a website from a search", () => {
  const answer = { url: "https://www.agnesobel.com/", reason: "Her site" };
  expect(readSearch(reply(answer))).toEqual(answer);
});

test.each([
  ["www.agnesobel.com", "https://www.agnesobel.com/"],
  // A browser would read this as a page of our own site.
  ["https:/agnesobel.com", "https://agnesobel.com/"],
])("completes the address %s", (url, expected) => {
  expect(readSearch(reply({ url, reason: "" })).url).toBe(expected);
});

test("does not cut a character in two, because the API refuses that", () => {
  expect(cut("ab🎸", 3)).toBe("ab");
  expect(cut("ab🎸", 4)).toBe("ab🎸");
  const description = `${"x".repeat(1499)}🎸`;
  expect(describeArtist({ ...ARTIST, description })).toContain("x\n</concert>");
});

test("reads that there is no website", () => {
  const answer = { url: null, reason: "Only Bandcamp" };
  expect(readSearch(reply(answer))).toEqual(answer);
  // One search worked and another failed.
  expect(readSearch(reply(answer, [FAILED, RESULTS]))).toEqual(answer);
});

test("a search that failed does not mean that there is no website", () => {
  const answer = { url: null, reason: "Nothing found" };
  expect(() => readSearch(reply(answer, [FAILED, FAILED]))).toThrow(
    'No search worked (unavailable, unavailable). The model gave "Nothing found"',
  );
  expect(() => readSearch(reply(answer, []))).toThrow(
    'No search worked (the model did not search). The model gave "Nothing found"',
  );
});

test.each([
  "javascript:alert(1)",
  "http://127.0.0.1/",
  "127.0.0.1",
  "not known",
])("does not accept %s", (url) => {
  expect(readSearch(reply({ url, reason: "" })).url).toBeNull();
});

test("refuses an answer that is not complete", () => {
  const answer = { url: null, reason: "" };
  expect(() => readSearch(reply(answer, [RESULTS], "max_tokens"))).toThrow(
    "The model stopped with max_tokens",
  );
  expect(() => readSearch({ stop_reason: "end_turn", content: [] })).toThrow(
    "The answer has no text",
  );
  expect(() => readSearch(reply('{"url":null,"reason":"\\u0000"}'))).toThrow(
    "null character",
  );
  expect(() => readVerdict(reply({ verdict: "maybe", reason: "" }))).toThrow();
});

test("the page check gets the address after redirects and the text", () => {
  const { messages } = buildJudge("claude-haiku-5-5", ARTIST, {
    address: "https://bets.example.org/",
    title: "Bets",
    summary: "",
    text: "Play now",
  });
  expect(messages[0]?.content).toContain("Address: https://bets.example.org/");
  expect(messages[0]?.content).toContain("Text: Play now");
  expect(
    readVerdict(reply({ verdict: "no", reason: "A betting site" })),
  ).toEqual({ result: "no", note: "A betting site" });
});
