import type Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod/v4";

/** Who is meant. Several artists can have the same name, so the model also gets one concert. */
export type Artist = { name: string; title: string; description: string };

/** The start of a text. It never ends with half of an emoji, because the API refuses that. */
export const cut = (text: string, length: number) =>
  text.slice(0, length).replace(/[\uD800-\uDBFF]$/, "");

export function describeArtist({ name, title, description }: Artist) {
  return [
    `Artist: ${name}`,
    `Concert title: ${title}`,
    "",
    "<concert>",
    cut(description, 1500),
    "</concert>",
  ].join("\n");
}

type Reply = Pick<Anthropic.Message, "stop_reason" | "content">;

/** Throws when the answer cannot be used. */
export function readJsonAnswer<T>(message: Reply, schema: z.ZodType<T>): T {
  if (message.stop_reason !== "end_turn") {
    throw new Error(`The model stopped with ${message.stop_reason}`);
  }
  // With web search, text before the last block can be a note about the search.
  const text = message.content.filter((block) => block.type === "text").at(-1);
  if (!text) throw new Error("The answer has no text");
  // Postgres cannot store the null character, so the escaped form is refused before parsing.
  if (text.text.includes("\\u0000")) {
    throw new Error("The answer contains a null character");
  }
  return schema.parse(JSON.parse(text.text));
}
