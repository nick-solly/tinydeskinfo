import type { Tagged, Trial } from "../trial.ts";
import { readVibes } from "./answer.ts";
import { buildVibeRequests } from "./run.ts";
import { onlyVisible } from "./store.ts";

/** The same concerts as the trial of the tags, with their own files. */
export const VIBE_TRIAL: Trial<Tagged> = {
  command: "trial --vibes",
  prefix: "vibe-",
  facets: ["vibe"],
  buildRequests: (model, sample) =>
    buildVibeRequests(model, onlyVisible(sample)),
  read: (message) => ({ tags: readVibes(message) }),
};
