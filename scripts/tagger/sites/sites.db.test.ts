import type Anthropic from "@anthropic-ai/sdk";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "vitest";

import {
  artistSites,
  concerts,
  videos,
  type ConcertType,
} from "../../../src/server/db/schema.ts";
import { isLocalDatabase } from "../safety.ts";
import { connect } from "../store.ts";
import type { OpenedPage } from "./page.ts";
import type { PageCheck } from "./rules.ts";
import { checkSites, findSites } from "./run.ts";
import { setSite } from "./store.ts";

// Never DATABASE_URL: on a developer's computer that is the production database.
const url = process.env.TEST_DATABASE_URL;
if (url && !isLocalDatabase(url)) {
  throw new Error("TEST_DATABASE_URL must be a local database");
}

type Result = PageCheck["result"];
const WRITE = { write: true, scheduled: false };
const addressOf = (artist: string) =>
  `https://${artist.toLowerCase()}.example.com/`;

describe.skipIf(!url)("websites with a database", () => {
  let connection: ReturnType<typeof connect>;
  /** The artists without a website. */
  let withoutSite: string[];
  /** What the check of a page gives, one result for each visit. The last one repeats. "yes" if missing. */
  let pages: Record<string, Result[]>;
  let searched: string[];
  let opened: string[];
  /** How many pages were opened before each pause. */
  let pauses: number[];
  let failJudge: boolean;
  let beforeSearch: (artist: string) => Promise<unknown>;

  beforeAll(async () => {
    connection = connect(url!);
    await migrate(connection.db, { migrationsFolder: "drizzle" });
  });
  afterAll(() => connection.close());
  beforeEach(async () => {
    withoutSite = [];
    pages = {};
    searched = [];
    opened = [];
    pauses = [];
    failJudge = false;
    beforeSearch = async () => undefined;
    /* eslint-disable drizzle/enforce-delete-with-where -- local test database */
    await connection.db.delete(videos);
    await connection.db.delete(artistSites);
    /* eslint-enable drizzle/enforce-delete-with-where */
  });

  let videoNumber = 0;
  async function addConcert(
    artistName: string | null,
    values: { type?: ConcertType; publishedAt?: string } = {},
  ) {
    const { type = "desk", publishedAt = "2025-01-02" } = values;
    const id = `video-${String(++videoNumber).padStart(5, "0")}`;
    await connection.db.insert(videos).values({
      id,
      title: `${artistName} in ${publishedAt}`,
      publishedAt: new Date(publishedAt),
    });
    await connection.db.insert(concerts).values({
      videoId: id,
      type,
      typeSource: "rule",
      artistName,
      inputHash: "test",
      taggedAt: new Date(),
    });
  }

  function reply(answer: unknown) {
    return {
      stop_reason: "end_turn",
      content: [
        { type: "web_search_tool_result", content: [] },
        { type: "text", text: JSON.stringify(answer) },
      ],
    } as unknown as Anthropic.Message;
  }

  const dependencies = () => ({
    db: connection.db,
    ask: async ({
      messages,
      tools,
    }: Anthropic.MessageCreateParamsNonStreaming) => {
      const question = messages[0]!.content as string;
      if (!tools) {
        if (failJudge) throw new Error("overloaded");
        const verdict = /^Text: (.*)$/m.exec(question)![1];
        return reply({ verdict, reason: `It says ${verdict}` });
      }
      const artist = /^Artist: (.*)$/m.exec(question)![1]!;
      searched.push(/^Concert title: (.*)$/m.exec(question)![1]!);
      await beforeSearch(artist);
      return reply({
        url: withoutSite.includes(artist) ? null : addressOf(artist),
        reason: "Found",
      });
    },
    pause: async () => {
      pauses.push(opened.length);
    },
    openPage: async (address: string): Promise<OpenedPage> => {
      opened.push(address);
      const results = pages[address] ?? [];
      const result =
        (results.length > 1 ? results.shift() : results[0]) ?? "yes";
      if (result === "refused" || result === "failed") {
        return { content: null, check: { result, note: "Status" } };
      }
      const text = result;
      return { content: { address, title: "", summary: "", text } };
    },
  });
  const find = (options = WRITE) => findSites(dependencies(), options);
  const check = (options = { write: true }) =>
    checkSites(dependencies(), options);

  const loadRows = async () =>
    Object.fromEntries(
      (await connection.db.select().from(artistSites)).map((row) => [
        row.artistName,
        row,
      ]),
    );
  const loadShown = async () =>
    Object.values(await loadRows())
      .filter(({ isShown }) => isShown)
      .map(({ artistName }) => artistName)
      .sort();

  /** Enough other links that hiding one of them is not more than a fifth. */
  async function addGoodLinks() {
    for (const name of ["A", "B", "C", "D", "E", "F"]) {
      await addConcert(name);
    }
  }

  test("searches each artist of a visible concert once, with the newest concert", async () => {
    await addConcert("Moby", { publishedAt: "2020-05-06" });
    await addConcert("Moby", { publishedAt: "2024-05-06" });
    await addConcert("Hidden", { type: "clip" });
    await addConcert(null);

    const { report, ok } = await find();
    expect(ok).toBe(true);
    expect(report).toContain("Searched 1 artists. 1 links are shown");
    expect(searched).toEqual(["Moby in 2024-05-06"]);
    expect(await loadRows()).toEqual({
      Moby: {
        artistName: "Moby",
        url: addressOf("Moby"),
        isShown: true,
        source: "model",
        note: "It says yes",
        searchedAt: expect.any(Date) as Date,
        checkedAt: expect.any(Date) as Date,
      },
    });

    await find();
    expect(searched).toHaveLength(1);
  });

  test("remembers that an artist has no website", async () => {
    await addConcert("Moby");
    withoutSite = ["Moby"];
    await find();
    await find();
    expect(searched).toHaveLength(1);
    expect((await loadRows()).Moby).toMatchObject({
      url: null,
      isShown: false,
      checkedAt: null,
    });
  });

  test("shows a new link only if the page belongs to the artist", async () => {
    for (const result of ["yes", "no", "unclear", "refused", "failed"]) {
      await addConcert(result);
      pages[addressOf(result)] = [result as Result];
    }
    const { report } = await find();
    expect(await loadShown()).toEqual(["yes"]);
    expect(Object.keys(await loadRows())).toHaveLength(5);
    expect(report).toContain("Not shown, check by hand (3)");
    expect(report).toContain("Rejected (1)");
  });

  test("opens a page again that did not load", async () => {
    await addConcert("Moby");
    pages[addressOf("Moby")] = ["failed", "yes"];
    await find();
    expect(opened).toHaveLength(2);
    expect(pauses).toEqual([1]);
    expect(await loadShown()).toEqual(["Moby"]);

    pages[addressOf("Moby")] = ["failed", "yes"];
    await check();
    expect(pauses).toEqual([1, 3]);
    expect(await loadShown()).toEqual(["Moby"]);
  });

  test("does not wait when every page loads", async () => {
    await addConcert("Moby");
    await find();
    await check();
    expect(pauses).toEqual([]);
  });

  test("searches again when the model fails after a page did not load at first", async () => {
    await addConcert("Moby");
    pages[addressOf("Moby")] = ["failed", "yes"];
    failJudge = true;
    const { report, ok } = await find();
    expect(ok).toBe(false);
    expect(report).toContain("Moby: Error: overloaded");
    expect(await loadRows()).toEqual({});

    failJudge = false;
    await find();
    expect(await loadShown()).toEqual(["Moby"]);
  });

  test("saves nothing when a search fails, and the next run tries again", async () => {
    await addConcert("Moby");
    beforeSearch = () => Promise.reject(new Error("overloaded"));
    const { report, ok } = await find();
    expect(ok).toBe(false);
    expect(report).toContain("Moby: Error: overloaded");
    expect(await loadRows()).toEqual({});

    beforeSearch = async () => undefined;
    expect((await find()).ok).toBe(true);
    expect(await loadShown()).toEqual(["Moby"]);
  });

  test("a dry run sends and saves nothing", async () => {
    await addConcert("Moby");
    const { report } = await find({ write: false, scheduled: false });
    expect(report).toContain("1 artists need a search, for about USD 0.02");
    expect((await check({ write: false })).report).toContain("0 links need");
    expect([searched, opened]).toEqual([[], []]);
    expect(await loadRows()).toEqual({});
  });

  test("a scheduled run stops before it costs too much", async () => {
    for (let index = 0; index < 21; index++) await addConcert(`A${index}`);
    await expect(find({ write: true, scheduled: true })).rejects.toThrow(
      "21 artists need a search. The scheduled run allows 20",
    );
    expect(searched).toEqual([]);
  });

  test("a link that a person sets during a search stays", async () => {
    await addConcert("Moby");
    beforeSearch = (artist) => setSite(connection.db, artist, null);
    await find();
    expect((await loadRows()).Moby).toMatchObject({
      url: null,
      source: "manual",
    });
  });

  test.each([
    ["no", false],
    ["failed", false],
    ["unclear", true],
    ["refused", true],
  ] as const)("after %s, a shown link is shown: %s", async (result, shown) => {
    await addGoodLinks();
    await addConcert("Moby");
    await find();
    pages[addressOf("Moby")] = [result];
    const { ok } = await check();
    expect(ok).toBe(true);
    expect((await loadRows()).Moby).toMatchObject({
      url: addressOf("Moby"),
      isShown: shown,
    });
  });

  test("shows a hidden link again when its page is back", async () => {
    await addGoodLinks();
    await addConcert("Moby");
    await find();
    pages[addressOf("Moby")] = ["failed"];
    await check();
    expect(await loadShown()).not.toContain("Moby");
    pages = {};
    expect((await check()).report).toContain("Shown again (1)");
    expect(await loadShown()).toContain("Moby");
  });

  test("changes nothing when it would hide too many links", async () => {
    await addGoodLinks();
    await find();
    const before = await loadRows();
    pages[addressOf("A")] = ["failed"];
    pages[addressOf("B")] = ["failed"];
    await expect(check()).rejects.toThrow("would hide 2 of 6 links");
    expect(await loadRows()).toEqual(before);
  });

  test("never hides a link that a person set, but reports it", async () => {
    await addConcert("Moby");
    await setSite(connection.db, "Moby", "https://moby.example.com/");
    pages["https://moby.example.com/"] = ["no"];
    const { report } = await check();
    expect(await loadShown()).toEqual(["Moby"]);
    expect(report).toContain(
      "Set by hand, but the check did not accept it (1)",
    );
    await find();
    expect(searched).toEqual([]);
  });

  test("a person can remove a link", async () => {
    await addConcert("Moby");
    await find();
    await setSite(connection.db, "Moby", null);
    expect((await loadRows()).Moby).toMatchObject({
      url: null,
      isShown: false,
      source: "manual",
    });
  });

  test("refuses an artist without a concert", async () => {
    await expect(
      setSite(connection.db, "Mobi", "https://moby.example.com/"),
    ).rejects.toThrow('No concert has the artist "Mobi"');
  });
});
