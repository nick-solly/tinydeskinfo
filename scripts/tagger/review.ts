import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { text } from "node:stream/consumers";

import { TAGS } from "../../src/lib/vocabulary.ts";
import { readJson, writeJson } from "./files.ts";
import type { Review, VideoReview } from "./score.ts";
import type { Candidate } from "./store.ts";
import {
  reviewFile,
  TAG_TRIAL,
  type Tagged,
  type Trial,
  type TrialAnswers,
} from "./trial.ts";

const PORT = 4321;

export function toReviewVideos(
  sample: Candidate[],
  answers: Record<string, TrialAnswers<Tagged>>,
) {
  return sample.map(({ video }) => {
    // The page shows the tags of all models together, without the model names.
    const evidence = new Map<string, Set<string>>();
    for (const modelAnswers of Object.values(answers)) {
      for (const tag of modelAnswers[video.id]?.tags ?? []) {
        const lines = evidence.get(tag.tag) ?? new Set();
        evidence.set(tag.tag, lines.add(`${tag.source}: ${tag.evidence}`));
      }
    }
    return {
      id: video.id,
      title: video.title,
      description: video.description,
      tags: [...evidence]
        .map(([id, lines]) => ({ id, evidence: [...lines].sort() }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    };
  });
}

export function createReviewServer(
  sample: Candidate[],
  answers: Record<string, TrialAnswers<Tagged>>,
  trial: Pick<Trial<Tagged>, "prefix" | "facets"> = TAG_TRIAL,
) {
  const file = reviewFile(trial);
  const vocabulary = TAGS.filter(({ facet }) => trial.facets.includes(facet));
  const videos = toReviewVideos(sample, answers);
  const ids = new Set(videos.map(({ id }) => id));
  return createServer((request, response) => {
    void (async () => {
      // Any website that is open in the browser can send requests to this computer. The Host
      // check stops a domain name that points here, and the Origin check stops a foreign save.
      const host = request.headers.host ?? "";
      const save = request.url === "/save" && request.method === "POST";
      if (
        !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
        (save && request.headers.origin !== `http://${host}`)
      ) {
        response.writeHead(403).end();
      } else if (request.url === "/data") {
        const review = readJson<Review>(file) ?? {};
        response.setHeader("Content-Type", "application/json");
        response.setHeader("Cache-Control", "no-store");
        response.end(JSON.stringify({ videos, vocabulary, review }));
      } else if (save) {
        const { id, answer } = JSON.parse(await text(request)) as {
          id: string;
          answer: VideoReview;
        };
        if (!ids.has(id)) {
          response.writeHead(400).end();
          return;
        }
        // Only this video is replaced, so an old browser tab cannot undo the others.
        const review = readJson<Review>(file) ?? {};
        writeJson(file, { ...review, [id]: answer });
        response.end();
      } else {
        response.setHeader("Content-Type", "text/html; charset=utf-8");
        response.end(readFileSync(new URL("review.html", import.meta.url)));
      }
    })().catch((error) => {
      console.error(error);
      response.writeHead(500).end();
    });
  });
}

/** Serves the review page on this computer only. Every click is saved. */
export function serveReview(
  sample: Candidate[],
  answers: Record<string, TrialAnswers<Tagged>>,
  trial: Pick<Trial<Tagged>, "prefix" | "facets"> = TAG_TRIAL,
) {
  createReviewServer(sample, answers, trial).listen(PORT, "127.0.0.1", () => {
    console.log(`Review the tags at http://localhost:${PORT}`);
    console.log(
      `Answers go to .tagger/${reviewFile(trial)}. Press Ctrl+C to stop.`,
    );
  });
}
