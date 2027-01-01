import { cut } from "./answer.ts";
import { isPublicAddress, isSameSite, type PageCheck } from "./rules.ts";

/** What a visitor of the page reads. */
export type PageContent = {
  /** After all redirects. */
  address: string;
  title: string;
  summary: string;
  text: string;
};

export type OpenedPage =
  { content: PageContent } | { content: null; check: PageCheck };

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 500_000;
/** Answers of sites that work, but do not want automatic visits. */
const REFUSALS = [401, 403, 405, 406, 429];

/** Opens a link as a visitor would, without running its scripts. Never throws. */
export async function openPage(
  url: string,
  fetchPage: typeof fetch = fetch,
): Promise<OpenedPage> {
  const stopped = (result: "refused" | "failed", note: string) => ({
    content: null,
    check: { result, note },
  });
  try {
    const response = await fetchPage(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; link-check/1.0)" },
    });
    const address = response.url || url;
    if (!isPublicAddress(address)) {
      return stopped("failed", "It leads to an address that is not public");
    }
    if (!response.ok) {
      // The new owner of an old domain often redirects it. That is not the artist's site.
      const refused =
        REFUSALS.includes(response.status) && isSameSite(url, address);
      return stopped(
        refused ? "refused" : "failed",
        `Status ${response.status} from ${address}`,
      );
    }
    return { content: readHtml(address, await readStart(response)) };
  } catch (error) {
    return stopped("failed", reasonOf(error));
  }
}

/** A network failure of fetch gives its reason in the cause. */
function reasonOf(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause as NodeJS.ErrnoException | undefined;
  return cause?.code ?? error.message;
}

async function readStart(response: Response) {
  const decoder = new TextDecoder();
  let html = "";
  let bytes = 0;
  const reader = response.body?.getReader();
  while (reader && bytes < MAX_BYTES) {
    const { done, value } = (await reader.read()) as {
      done: boolean;
      value?: Uint8Array;
    };
    if (done || !value) break;
    bytes += value.length;
    html += decoder.decode(value, { stream: true });
  }
  await reader?.cancel();
  return html;
}

/**
 * Good enough for a model to read. It is never shown as HTML. No pattern here may search to the end of
 * the page again and again, because a bad page could then block the whole run for minutes.
 */
export function readHtml(address: string, html: string): PageContent {
  const summary = [...html.matchAll(/<meta\b[^<>]*>/gi)]
    .map(([tag]) => tag)
    .filter((tag) => /description|og:title|og:site_name/i.test(tag))
    .map((tag) => /content=(?:"([^"]*)"|'([^']*)')/i.exec(tag))
    .map((match) => match?.[1] ?? match?.[2] ?? "")
    .filter(Boolean)
    .join(" | ");
  return {
    address,
    title: cut(toText(/<title[^<>]*>([^<]*)/i.exec(html)?.[1] ?? ""), 200),
    summary: cut(toText(summary), 600),
    text: cut(toText(html), 3000),
  };
}

function toText(html: string) {
  return withoutHiddenParts(html)
    .replace(/<[^<>]+>/g, " ")
    .replace(/&[#\w]+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Removes the scripts, styles and drawings. */
function withoutHiddenParts(html: string) {
  const start = /<(script|style|noscript|svg)\b/gi;
  const neverEnds = new Set<string>();
  let result = "";
  let position = 0;
  for (let match = start.exec(html); match; match = start.exec(html)) {
    const name = match[1]!.toLowerCase();
    if (neverEnds.has(name)) continue;
    const end = new RegExp(`</${name}>`, "gi");
    end.lastIndex = start.lastIndex;
    if (!end.test(html)) {
      neverEnds.add(name);
      continue;
    }
    result += `${html.slice(position, match.index)} `;
    position = start.lastIndex = end.lastIndex;
  }
  return result + html.slice(position);
}
