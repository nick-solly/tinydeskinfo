import { describe, expect, test } from "vitest";

import {
  addsNothing,
  findTag,
  tagGroups,
  tagIds,
  TAGS,
  tagsToShow,
  withBroadTags,
} from "./vocabulary";

test("every id is unique and fits the database column", () => {
  expect(new Set(TAGS.map((tag) => tag.id)).size).toBe(TAGS.length);
  for (const { id } of TAGS) expect(id).toMatch(/^[a-z][a-z-]{1,38}[a-z]$/);
});

test("finds a tag by its id", () => {
  expect(findTag("banjo")).toEqual({
    id: "banjo",
    label: "Banjo",
    facet: "instrument",
  });
});

test("genres have one level", () => {
  const genres = tagGroups("genre");
  expect(genres).toHaveLength(17);
  for (const { broad, specific } of genres) {
    expect(broad.includes).toBeTruthy();
    expect(specific).toEqual([]);
  }
  expect(findTag("r-and-b-and-soul")?.label).toBe("R&B and soul");
  expect(findTag("cumbia")).toBeUndefined();
});

test("vibes have one level", () => {
  const vibes = tagGroups("vibe");
  expect(vibes).toHaveLength(9);
  for (const { broad, specific } of vibes) {
    expect(broad.includes).toBeTruthy();
    expect(specific).toEqual([]);
  }
  expect(findTag("calm")).toMatchObject({ label: "Calm", facet: "vibe" });
});

test("lists the ids of one facet", () => {
  expect(tagIds("vibe")).toContain("tender");
  expect(tagIds("vibe")).not.toContain("jazz");
  expect(tagIds("instrument")).toContain("piano");
  expect(
    [...tagIds("genre"), ...tagIds("vibe"), ...tagIds("instrument")].sort(),
  ).toEqual(TAGS.map(({ id }) => id).sort());
});

test("the groups contain every instrument once, below its broad tag", () => {
  const groups = tagGroups("instrument");
  expect(groups.flatMap(({ broad, specific }) => [broad, ...specific])).toEqual(
    TAGS.filter(({ facet }) => facet === "instrument"),
  );
  const ids = (broad: string) =>
    groups
      .find((group) => group.broad.id === broad)
      ?.specific.map(({ id }) => id);
  expect(ids("strings")).toEqual(["violin", "viola", "cello", "harp"]);
  expect(ids("drums")).toEqual([]);
});

test("an unknown id has no tag", () => {
  expect(findTag("kazoo")).toBeUndefined();
});

describe("the broad tags that a concert also has", () => {
  const all = (ids: string[]) => [...withBroadTags(ids)].sort();

  test("an electric guitar is also a guitar, but not the reverse", () => {
    expect(all(["electric-guitar"])).toEqual([
      "electric-guitar",
      "guitar-family",
    ]);
    expect(all(["guitar-family"])).toEqual(["guitar-family"]);
  });

  test("backing vocals or a choir do not give a lead singer", () => {
    expect(all(["backing-vocals", "choir"])).toEqual([
      "backing-vocals",
      "choir",
    ]);
    expect(all(["vocals", "choir"])).toEqual(["choir", "vocals"]);
  });

  test("genres and unknown ids give nothing more", () => {
    expect(all(["jazz", "kazoo"])).toEqual(["jazz", "kazoo"]);
  });
});

describe("a tag that adds nothing", () => {
  test("a broad tag adds nothing beside one of its specific tags", () => {
    expect(addsNothing("keys", ["piano", "jazz"])).toBe(true);
    expect(addsNothing("keys", ["keys", "violin"])).toBe(false);
    expect(addsNothing("piano", ["keys", "organ"])).toBe(false);
  });

  test("the lead vocals always add something", () => {
    expect(addsNothing("vocals", ["backing-vocals", "choir"])).toBe(false);
  });

  test("is not shown, and the others keep the order of the vocabulary", () => {
    const ids = ["piano", "keys", "bass", "backing-vocals", "vocals", "jazz"];
    expect(tagsToShow(ids).map(({ label }) => label)).toEqual([
      "Jazz",
      "Vocals",
      "Backing vocals",
      "Bass",
      "Piano",
    ]);
  });
});
