import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";

import { findTag, LEAD_VOCALS, TAGS } from "../../src/lib/vocabulary.ts";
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
      source: z.enum(["text", "image", "knowledge"]),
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

  const genres = new Set(tags.filter(isGenre).map(({ tag }) => tag));
  if (genres.size > MAX_GENRES) {
    throw new Error(`Too many genres: ${[...genres].join(", ")}`);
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

const MAX_GENRES = 3;

const isGenre = ({ tag }: AnswerTag) => findTag(tag)!.facet === "genre";

/**
 * One row per tag and source. A genre comes from the text, or from what the model knows about the
 * artist. An instrument comes from the text or an image. Everything else is dropped. A known genre
 * is also dropped when the text supports it, or when there would be too many genres.
 * A broad tag is removed when one of its specific tags is present with text evidence,
 * or when both are from the image. Image tags can be deleted later, so an image tag
 * must not remove a broad tag that has text evidence. The lead vocals always stay.
 */
function cleanTags(tags: AnswerTag[]): AnswerTag[] {
  const textGenres = new Set(
    tags
      .filter((tag) => isGenre(tag) && tag.source === "text")
      .map(({ tag }) => tag),
  );
  const knownGenres = new Set(
    tags
      .filter((tag) => isGenre(tag) && tag.source === "knowledge")
      .map(({ tag }) => tag)
      .filter((tag) => !textGenres.has(tag)),
  );
  const allowedKnown = [...knownGenres].slice(
    0,
    Math.max(0, MAX_GENRES - textGenres.size),
  );
  const unique = new Map(
    tags
      .filter((tag) => {
        if (tag.source === "text") return true;
        if (tag.source === "image") return !isGenre(tag);
        return allowedKnown.includes(tag.tag);
      })
      .map((tag) => [
        `${tag.tag}/${tag.source}`,
        { ...tag, evidence: tag.evidence.slice(0, 200) },
      ]),
  );
  const kept = [...unique.values()];
  const specific = kept.filter(({ tag }) => findTag(tag)!.broad !== tag);
  return kept.filter(({ tag, source }) => {
    if (tag === LEAD_VOCALS || findTag(tag)!.broad !== tag) return true;
    return !specific.some(
      (child) =>
        findTag(child.tag)!.broad === tag &&
        (child.source === "text" || source === "image"),
    );
  });
}

/** A real calendar day from 2008-01-01 (the first Tiny Desk year) up to today. */
export function isDate(value: string | null) {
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
