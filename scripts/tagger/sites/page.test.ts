import { expect, test } from "vitest";

import { openPage, readHtml } from "./page.ts";

const URL_ = "http://artist.example.com/";

/** A fetch that gives one answer, as if it came from `address`. */
const answer =
  (body: string, status = 200, address = URL_): typeof fetch =>
  async () => {
    const response = new Response(body, { status });
    Object.defineProperty(response, "url", { value: address });
    return response;
  };

test("reads what a visitor sees", () => {
  const html = `<html><head><title> Agnes &amp; Obel </title>
    <meta name="description" content="Danish singer's site">
    <meta content='Agnes Obel' property='og:title'>
    <style>.a { color: red }</style></head>
    <body><script>track("x")</script><h1>Tour</h1><p>Berlin,<br>Paris</p></body></html>`;
  expect(readHtml(URL_, html)).toEqual({
    address: URL_,
    title: "Agnes Obel",
    summary: "Danish singer's site | Agnes Obel",
    text: "Agnes Obel Tour Berlin, Paris",
  });
});

test.each(["<", "<script>", "<svg ", "<meta ", "<title "])(
  "reads a page of only %j in a short time",
  (tag) => {
    const start = performance.now();
    readHtml(URL_, tag.repeat(500_000 / tag.length));
    expect(performance.now() - start).toBeLessThan(1000);
  },
);

test("reads the text around a script that never ends", () => {
  const html = "<style>a{}</style><p>Tour</p><script>x</script><script>Berlin";
  expect(readHtml(URL_, html).text).toBe("Tour Berlin");
});

test("gives the address after all redirects", async () => {
  const page = await openPage(
    URL_,
    answer("<title>Bets</title>", 200, "https://bets.example.org/"),
  );
  expect(page.content).toMatchObject({
    address: "https://bets.example.org/",
    title: "Bets",
  });
});

test.each([
  [403, URL_, "refused"],
  [429, "https://www.artist.example.com/", "refused"],
  // The new owner of the domain refuses automatic visits.
  [403, "https://bets.example.org/", "failed"],
  [404, URL_, "failed"],
  [503, URL_, "failed"],
])("status %i from %s is %s", async (status, address, result) => {
  const page = await openPage(URL_, answer("", status, address));
  expect(page).toMatchObject({ content: null, check: { result } });
});

test("does not read a page on this computer or its network", async () => {
  const page = await openPage(URL_, answer("secret", 200, "http://127.0.0.1/"));
  expect(page).toMatchObject({ content: null, check: { result: "failed" } });
});

test("gives the reason when there is no connection", async () => {
  const page = await openPage(URL_, async () => {
    throw new TypeError("fetch failed", {
      cause: Object.assign(new Error("not found"), { code: "ENOTFOUND" }),
    });
  });
  expect(page).toEqual({
    content: null,
    check: { result: "failed", note: "ENOTFOUND" },
  });
});

test("stops reading a page that never ends", async () => {
  const endless = new ReadableStream<Uint8Array>({
    pull: (controller) => controller.enqueue(new Uint8Array(100_000).fill(97)),
  });
  const page = await openPage(URL_, async () => new Response(endless));
  expect(page.content?.text).toHaveLength(3000);
});
