import { expect, test } from "vitest";

import {
  assertWriteAllowed,
  describeDatabase,
  isLocalDatabase,
} from "./safety.ts";

const REMOTE = "postgresql://user:secret@pooler.example.com:5432/postgres";
const LOCAL = "postgresql://postgres:postgres@localhost:5432/postgres";

test("refuses to write to a remote database without --production", () => {
  expect(() =>
    assertWriteAllowed({ url: REMOTE, write: true, production: false }),
  ).toThrow("--production");
});

test("refuses --production with a local database", () => {
  expect(() =>
    assertWriteAllowed({ url: LOCAL, write: true, production: true }),
  ).toThrow(
    "This database is on this computer. Remove --production, or check DATABASE_URL: a value in the terminal replaces the one in .env.",
  );
});

test.each([
  { url: LOCAL, write: false, production: true },
  { url: REMOTE, write: false, production: false },
  { url: REMOTE, write: true, production: true },
  { url: LOCAL, write: true, production: false },
])("allows %o", (options) => {
  expect(() => assertWriteAllowed(options)).not.toThrow();
});

test.each([
  "postgresql://u:p@localhost:5432/x",
  "postgresql://u:p@127.0.0.1:55432/x",
])("treats %s as local", (url) => {
  expect(isLocalDatabase(url)).toBe(true);
});

test.each([
  "postgresql://u:p@localhost.example.com/x",
  "postgresql://u:p@localhost,prod.example.com/x",
  "postgresql://u:localhost@prod.example.com/x",
  "postgresql:///x",
])("treats %s as not local", (url) => {
  expect(isLocalDatabase(url)).toBe(false);
});

test("describes a database by its host and name only", () => {
  expect(describeDatabase(REMOTE)).toBe("pooler.example.com/postgres");
});

test.each([
  "user:secret@pooler.example.com",
  "postgresql://user:sec/ret@pooler.example.com/postgres",
  "postgresql://user:12/secret@pooler.example.com/postgres",
])("does not repeat an invalid URL: %s", (url) => {
  expect(() => describeDatabase(url)).toThrow(
    /^DATABASE_URL is not a valid database URL$/,
  );
});

test.each([
  "postgresql://user:sec@ret?x@host/db",
  "postgresql://user:sec@ret#x@host/db",
  "postgresql://user:12/sec?ret@host/db",
])("refuses %s without repeating a part of it", (url) => {
  for (const read of [describeDatabase, isLocalDatabase]) {
    expect(() => read(url)).toThrow(
      /^DATABASE_URL is not a valid database URL$/,
    );
  }
});

test("accepts a query, and does not print it", () => {
  expect(describeDatabase(`${REMOTE}?sslmode=require`)).toBe(
    "pooler.example.com/postgres",
  );
});
