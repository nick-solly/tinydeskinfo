/** The errors never repeat the URL, because it holds the password. */
function parseDatabaseUrl(value: string) {
  const url = URL.canParse(value) ? new URL(value) : null;
  // An "@" in the path means that a "/" in the password moved the end of the host.
  if (
    !url ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    url.pathname.includes("@")
  ) {
    throw new Error("DATABASE_URL is not a valid database URL");
  }
  return url;
}

/** Checks only the URL. A tunnel from localhost to a remote database counts as local. */
export function isLocalDatabase(url: string) {
  return ["localhost", "127.0.0.1"].includes(parseDatabaseUrl(url).hostname);
}

/** The host and the database name, without the user and the password. */
export function describeDatabase(url: string) {
  const { hostname, pathname } = parseDatabaseUrl(url);
  return `${hostname}${pathname}`;
}

export function assertWriteAllowed(options: {
  url: string;
  write: boolean;
  production: boolean;
}) {
  if (!options.write) return;
  const local = isLocalDatabase(options.url);
  if (options.production && local) {
    throw new Error(
      "This database is on this computer. Remove --production, or check DATABASE_URL: a value in the terminal replaces the one in .env.",
    );
  }
  if (!options.production && !local) {
    throw new Error(
      "This database is not local. Add --production to write to it.",
    );
  }
}
