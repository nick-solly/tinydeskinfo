import type { ConcertType } from "../../src/server/db/schema.ts";

/** Promos and clips can have the title of a concert. The model decides about shorter videos. */
const MIN_CONCERT_SECONDS = 300;

/** Returns null when the model must decide. */
export function typeFromTitle(
  title: string,
  durationSeconds: number,
): ConcertType | null {
  const text = title.trim().toLowerCase();
  if (text.includes("top shelf")) return "talk";
  if (text.includes("from the archives")) return "archive";
  if (/tiny desk (\(home\)|home) concert/.test(text)) return "home";
  if (
    /tiny desk (concerts )?(korea|japan|brasil)/.test(text) &&
    durationSeconds >= MIN_CONCERT_SECONDS
  ) {
    return "international";
  }
  if (text.endsWith(": tiny desk family hour")) return "family_hour";
  if (
    /tiny desk concerts?:?$/.test(text) &&
    durationSeconds >= MIN_CONCERT_SECONDS
  ) {
    return "desk";
  }
  return null;
}

/** Returns null when the title does not show the artist clearly. */
export function artistFromTitle(title: string): string | null {
  const text = title.trim();

  // "Tiny Desk Brasil: João Gomes", "Tiny Desk Meets SXSW: Maxo Kream"
  const afterColon = /^tiny desk [^:]+:\s*(.+)$/i.exec(text);
  if (afterColon) return afterColon[1]!;

  const beforeColon = /^([^:]+):/.exec(text);
  if (beforeColon) {
    return beforeColon[1]!
      .replace(/, \d{4} tiny desk contest winner$/i, "")
      .trim();
  }

  // "Ben Williams, NPR Tiny Desk Concert"
  const noColon = /^(.+?)["”]?,? (?:npr )?(?:music )?tiny desk concert/i.exec(
    text,
  );
  return noColon ? noColon[1]! : null;
}
