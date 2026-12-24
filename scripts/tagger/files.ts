import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

/** Local files of the tagger. Git ignores this folder. */
const FOLDER = ".tagger";

export function readJson<T>(name: string): T | null {
  try {
    return JSON.parse(readFileSync(`${FOLDER}/${name}`, "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export function writeText(name: string, text: string) {
  mkdirSync(FOLDER, { recursive: true });
  writeFileSync(`${FOLDER}/${name}`, text);
  return `${FOLDER}/${name}`;
}

export function writeJson(name: string, value: unknown) {
  return writeText(name, JSON.stringify(value, null, 2));
}
