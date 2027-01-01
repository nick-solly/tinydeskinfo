import type Anthropic from "@anthropic-ai/sdk";

import {
  CHECK_COST,
  MAX_DIRECT_REQUESTS,
  SITE_MODEL,
  SITE_SEARCH_COST,
} from "../config.ts";
import type { Database } from "../store.ts";
import type { Artist } from "./answer.ts";
import { buildJudge, readVerdict } from "./judge.ts";
import type { OpenedPage } from "./page.ts";
import { hidesTooMany, isShownAfter, type PageCheck } from "./rules.ts";
import { buildSearch, readSearch } from "./search.ts";
import {
  loadArtistsToSearch,
  loadSites,
  saveChecks,
  saveSearch,
  type Site,
} from "./store.ts";

/** A normal day has only a few new artists. */
const MAX_SCHEDULED_ARTISTS = MAX_DIRECT_REQUESTS;
const PARALLEL = 10;
const MAX_FAILURE_RATE = 0.1;

export type SiteDependencies = {
  db: Database;
  ask: (
    params: Anthropic.MessageCreateParamsNonStreaming,
  ) => Promise<Pick<Anthropic.Message, "stop_reason" | "content">>;
  openPage: (url: string) => Promise<OpenedPage>;
  /** Waits before pages that did not load are opened again. A website can be away for a minute. */
  pause: () => Promise<void>;
};

type Report = { report: string; ok: boolean };
type Checked = { name: string; url: string; check: PageCheck };

/** Searches the website of each artist that was not searched yet. */
export async function findSites(
  { db, ask, openPage, pause }: SiteDependencies,
  options: { write: boolean; scheduled: boolean },
): Promise<Report> {
  const artists = await loadArtistsToSearch(db);
  if (options.scheduled && artists.length > MAX_SCHEDULED_ARTISTS) {
    throw new Error(
      `${artists.length} artists need a search. The scheduled run allows ${MAX_SCHEDULED_ARTISTS}. Run find-sites by hand.`,
    );
  }
  if (!options.write) {
    const cost = (artists.length * (SITE_SEARCH_COST + CHECK_COST)).toFixed(2);
    return {
      ok: true,
      report: [
        "Dry run. Nothing was sent or saved. Add --write to run it.",
        `${artists.length} artists need a search, for about USD ${cost}.`,
      ].join("\n"),
    };
  }

  const checked: Checked[] = [];
  const withoutSite: string[] = [];
  const failures: string[] = [];
  const toRetry: (Artist & { url: string })[] = [];

  await inParallel(artists, async (artist) => {
    const { name } = artist;
    let url: string | null, reason: string;
    let check: PageCheck | null = null;
    try {
      ({ url, reason } = readSearch(
        await ask(buildSearch(SITE_MODEL, artist)),
      ));
      if (url) check = await checkPage({ ask, openPage }, artist, url);
    } catch (error) {
      failures.push(`${name}: ${String(error)}`);
      return;
    }
    if (url && check?.result === "failed") {
      toRetry.push({ ...artist, url });
      return;
    }
    // A database error stops the run. Everything that is saved stays, so the next run does not pay
    // for it again.
    await saveSearch(db, name, {
      url,
      isShown: check !== null && isShownAfter(check, false),
      note: check?.note ?? reason,
      isChecked: check !== null,
    });
    if (url && check) checked.push({ name, url, check });
    else withoutSite.push(`${name}: ${reason}`);
  });

  if (toRetry.length > 0) await pause();
  await inParallel(toRetry, async (artist) => {
    const { name, url } = artist;
    let check: PageCheck;
    try {
      check = await checkPage({ ask, openPage }, artist, url);
    } catch (error) {
      // The model failed, not the website. Nothing is saved, so the next run searches again.
      failures.push(`${name}: ${String(error)}`);
      return;
    }
    await saveSearch(db, name, {
      url,
      isShown: isShownAfter(check, false),
      note: check.note,
      isChecked: true,
    });
    checked.push({ name, url, check });
  });

  const shown = checked.filter(({ check }) => check.result === "yes");
  return {
    ok: failures.length <= artists.length * MAX_FAILURE_RATE,
    report: [
      `Searched ${artists.length} artists. ${shown.length} links are shown, and ${failures.length} searches failed.`,
      ...section("Failed, the next run tries again", failures),
      ...section(
        "Not shown, check by hand",
        linesOf(checked, ["unclear", "refused", "failed"]),
      ),
      ...section("Rejected", linesOf(checked, ["no"])),
      ...section("No website found", withoutSite),
      ...section("Shown", linesOf(checked, ["yes"])),
    ].join("\n"),
  };
}

/** Opens every link again, and hides the ones that no longer belong to the artist. */
export async function checkSites(
  { db, ask, openPage, pause }: SiteDependencies,
  options: { write: boolean },
): Promise<Report> {
  const sites = await loadSites(db);
  if (!options.write) {
    return {
      ok: true,
      report: [
        "Dry run. Nothing was sent or saved. Add --write to run it.",
        `${sites.length} links need a check, for about USD ${(sites.length * CHECK_COST).toFixed(2)}.`,
      ].join("\n"),
    };
  }

  const checks = new Map<Site, PageCheck>();
  const failures = new Map<Site, string>();
  const checkAll = (items: Site[]) =>
    inParallel(items, async (site) => {
      try {
        checks.set(site, await checkPage({ ask, openPage }, site, site.url));
        failures.delete(site);
      } catch (error) {
        // The model failed, not the website. The link stays as it is.
        checks.delete(site);
        failures.set(site, `${site.name}: ${String(error)}`);
      }
    });
  await checkAll(sites);
  const toRetry = sites.filter(
    (site) => failures.has(site) || checks.get(site)?.result === "failed",
  );
  if (toRetry.length > 0) await pause();
  await checkAll(toRetry);

  const results = [...checks].map(([site, check]) => ({
    ...site,
    check,
    isShownNow:
      site.source === "manual"
        ? site.isShown
        : isShownAfter(check, site.isShown),
  }));
  const hidden = results.filter((item) => item.isShown && !item.isShownNow);
  const shownBefore = sites.filter((site) => site.isShown).length;
  if (hidesTooMany(hidden.length, shownBefore)) {
    throw new Error(
      `The check would hide ${hidden.length} of ${shownBefore} links. Nothing was changed. The cause is probably the network, so run it again later. Examples:\n${linesOf(
        hidden.slice(0, 10),
      ).join("\n")}`,
    );
  }

  await saveChecks(
    db,
    results.map(({ name, url, check, isShownNow }) => ({
      name,
      url,
      isShown: isShownNow,
      note: check.note,
    })),
  );

  const back = results.filter((item) => !item.isShown && item.isShownNow);
  const manual = results.filter(
    ({ source, check }) => source === "manual" && check.result !== "yes",
  );
  const unsure = results.filter(
    ({ source, isShownNow, check }) =>
      source === "model" && isShownNow && check.result !== "yes",
  );
  return {
    ok: failures.size <= sites.length * MAX_FAILURE_RATE,
    report: [
      `Checked ${results.length} links. ${hidden.length} are now hidden, ${back.length} are shown again, and ${failures.size} checks failed.`,
      ...section("Failed, nothing was changed", [...failures.values()]),
      ...section(
        "Set by hand, but the check did not accept it",
        linesOf(manual),
      ),
      ...section("Now hidden", linesOf(hidden)),
      ...section("Shown again", linesOf(back)),
      ...section(
        "Still shown, but the check could not decide",
        linesOf(unsure),
      ),
    ].join("\n"),
  };
}

async function checkPage(
  { ask, openPage }: Pick<SiteDependencies, "ask" | "openPage">,
  artist: Artist,
  url: string,
): Promise<PageCheck> {
  const page = await openPage(url);
  if (!page.content) return page.check;
  return readVerdict(await ask(buildJudge(SITE_MODEL, artist, page.content)));
}

/** Runs a few at a time. After an error it starts nothing new, because each start can cost money. */
async function inParallel<T>(items: T[], work: (item: T) => Promise<void>) {
  const queue = [...items];
  const worker = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      try {
        await work(item);
      } catch (error) {
        queue.length = 0;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
}

function linesOf(items: Checked[], results?: PageCheck["result"][]) {
  return items
    .filter(({ check }) => !results || results.includes(check.result))
    .map(
      ({ name, url, check }) =>
        `${name}: ${url} (${check.result}: ${check.note})`,
    );
}

const section = (title: string, lines: string[]) =>
  lines.length ? ["", `${title} (${lines.length})`, ...lines.sort()] : [];
