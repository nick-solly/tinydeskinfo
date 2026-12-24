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
  // Postgres cannot store the null character, so the escaped form is refused before parsing.
  if (text.text.includes("\\u0000")) {
    throw new Error("The answer contains a null character");
  }
  const answer = AnswerSchema.parse(JSON.parse(text.text));

  const type = knownType ?? answer.type;
  const tags = isVisible(type) ? cleanTags(answer.tags) : [];
  // The model gives no tags for hidden types, so this answer is missing its tags, not complete.
  if (
    knownType &&
    isVisible(knownType) &&
    !isVisible(answer.type) &&
    tags.length === 0
  ) {
    throw new Error(
      `The model called this concert ${answer.type} and gave no tags`,
    );
  }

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
    artist_name: (answer.artist_name?.trim() ?? "") || null,
    performed_on:
      type === "archive" && isDate(answer.performed_on)
        ? answer.performed_on
        : null,
    instruments_complete:
      answer.instruments_complete &&
      tags.some(
        ({ tag, source }) =>
          source === "text" && findTag(tag)!.facet === "instrument",
      ),
    tags,
  };
}

/**
 * One row per tag and source. Genres need text evidence, so image genres are dropped.
 * A broad tag is removed when one of its specific tags is present with text evidence,
 * or when both are from the image. Image tags can be deleted later, so an image tag
 * must not remove a broad tag that has text evidence.
 */
function cleanTags(tags: AnswerTag[]): AnswerTag[] {
  const unique = new Map(
    tags
      .filter(
        ({ tag, source }) =>
          source === "text" || findTag(tag)!.facet !== "genre",
      )
      .map((tag) => [
        `${tag.tag}/${tag.source}`,
        { ...tag, evidence: tag.evidence.slice(0, 200) },
      ]),
  );
  const kept = [...unique.values()];
  const specific = kept.filter(({ tag }) => findTag(tag)!.broad !== tag);
  return kept.filter(({ tag, source }) => {
    if (findTag(tag)!.broad !== tag) return true;
    return !specific.some(
      (child) =>
        findTag(child.tag)!.broad === tag &&
        (child.source === "text" || source === "image"),
    );
  });
}

/** A real calendar day from 2008-01-01 (the first Tiny Desk year) up to today. */
function isDate(value: string | null) {
  if (value === null || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  const today = new Date().toISOString().slice(0, 10);
  return (
    !Number.isNaN(time) &&
    new Date(time).toISOString().slice(0, 10) === value &&
    value >= "2008-01-01" &&
    value <= today
  );
}
