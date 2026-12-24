/** Checks only the URL. A tunnel from localhost to a remote database counts as local. */
export function isLocalDatabase(url: string) {
  return ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
}

export function assertWriteAllowed(options: {
  url: string;
  write: boolean;
  production: boolean;
}) {
  if (!options.write || options.production) return;
  if (!isLocalDatabase(options.url)) {
    throw new Error(
      "This database is not local. Add --production to write to it.",
    );
  }
}
