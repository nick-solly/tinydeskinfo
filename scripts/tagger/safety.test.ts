import { expect, test } from "vitest";

import { assertWriteAllowed } from "./safety.ts";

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
