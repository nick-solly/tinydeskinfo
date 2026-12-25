/** The errors never repeat the URL, because it holds the password. */
function parseDatabaseUrl(value: string) {
  const url = URL.canParse(value) ? new URL(value) : null;
  // A "/", "?" or "#" in the password that is not escaped moves the end of the host. The rest of the
  // password, with its "@", is then in the path, the query or the fragment.
  if (
    !url ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    [url.pathname, url.search, url.hash].some((part) => part.includes("@"))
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
