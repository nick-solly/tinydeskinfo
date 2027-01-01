import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";

import { tagIds } from "../../../src/lib/vocabulary.ts";
import type { AnswerTag } from "../answer.ts";
import { cut, readJsonAnswer } from "../sites/answer.ts";

const MAX_VIBES = 2;

export const VibeSchema = z.object({
  vibes: z.array(
    z.object({
      tag: z.enum(tagIds("vibe")),
      source: z.enum(["text", "knowledge"]),
      evidence: z.string(),
    }),
  ),
});

/**
 * One row for each vibe. If a vibe has both sources, the text wins. Throws when the answer cannot be
 * used. The caller tries again once.
 */
export function readVibes(
  message: Pick<Anthropic.Message, "stop_reason" | "content">,
): AnswerTag[] {
  const { vibes } = readJsonAnswer(message, VibeSchema);
  const byId = new Map<string, AnswerTag>();
  for (const vibe of vibes) {
    if (byId.get(vibe.tag)?.source === "text") continue;
    byId.set(vibe.tag, { ...vibe, evidence: cut(vibe.evidence, 200) });
  }
  if (byId.size > MAX_VIBES) {
    throw new Error(`Too many vibes: ${[...byId.keys()].join(", ")}`);
  }
  return [...byId.values()];
}
