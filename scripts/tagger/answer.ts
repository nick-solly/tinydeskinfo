import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";

import { findTag, TAGS } from "../../src/lib/vocabulary.ts";
import {
  CONCERT_TYPES,
  GROUP_SIZES,
  VISIBLE_TYPES,
  type ConcertType,
} from "../../src/server/db/schema.ts";

/** Only a person can mark a video as a duplicate. */
export const MODEL_TYPES = CONCERT_TYPES.filter((type) => type !== "duplicate");

export const AnswerSchema = z.object({
  type: z.enum(MODEL_TYPES),
  artist_name: z.string().nullable(),
  performed_on: z.string().nullable(),
  group_size: z.enum(GROUP_SIZES),
  instruments_complete: z.boolean(),
  tags: z.array(
    z.object({
      tag: z.enum(TAGS.map((tag) => tag.id)),
      source: z.enum(["text", "image"]),
      evidence: z.string(),
    }),
  ),
});

export type Answer = z.infer<typeof AnswerSchema>;
export type AnswerTag = Answer["tags"][number];

export function isVisible(type: ConcertType) {
  return (VISIBLE_TYPES as readonly string[]).includes(type);
}

/** Throws when the answer cannot be used. The caller tries again once. */
export function readAnswer(
  message: Pick<Anthropic.Message, "stop_reason" | "content">,
  knownType: ConcertType | null,
): Answer {
  if (message.stop_reason !== "end_turn") {
    throw new Error(`The model stopped with ${message.stop_reason}`);
  }
  const text = message.content.filter((block) => block.type === "text").at(-1);
  if (!text) throw new Error("The answer has no text");
  const answer = AnswerSchema.parse(JSON.parse(text.text));

  const type = knownType ?? answer.type;
  const tags = isVisible(type) ? cleanTags(answer.tags) : [];

  const broadGenres = new Set(
    tags
      .map(({ tag }) => findTag(tag)!)
      .filter((tag) => tag.facet === "genre")
      .map((tag) => tag.broad),
  );
  if (broadGenres.size > 3) {
    throw new Error(`Too many genres: ${[...broadGenres].join(", ")}`);
  }

  return {
    ...answer,
    type: type as Answer["type"],
    performed_on:
      type === "archive" && isDate(answer.performed_on)
        ? answer.performed_on
        : null,
    tags,
  };
}

/** One row per tag and source, without a broad tag when one of its specific tags is present. */
function cleanTags(tags: AnswerTag[]): AnswerTag[] {
  const unique = new Map(
    tags.map((tag) => [
      `${tag.tag}/${tag.source}`,
      { ...tag, evidence: tag.evidence.slice(0, 200) },
    ]),
  );
  const broadOfSpecific = new Set(
    tags
      .map(({ tag }) => findTag(tag)!)
      .filter((tag) => tag.broad !== tag.id)
      .map((tag) => tag.broad),
  );
  return [...unique.values()].filter(({ tag }) => !broadOfSpecific.has(tag));
}

function isDate(value: string | null) {
  return (
    value !== null &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}
