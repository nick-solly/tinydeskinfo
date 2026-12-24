import { expect, test } from "vitest";

import { assertWriteAllowed, isLocalDatabase } from "./safety.ts";

const REMOTE = "postgresql://user:secret@pooler.example.com:5432/postgres";
const LOCAL = "postgresql://postgres:postgres@localhost:5432/postgres";

test("refuses to write to a remote database without --production", () => {
  expect(() =>
    assertWriteAllowed({ url: REMOTE, write: true, production: false }),
  ).toThrow("--production");
});

test.each([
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
