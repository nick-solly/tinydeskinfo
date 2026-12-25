import { expect, test } from "vitest";

import { artistFromTitle, typeFromTitle } from "./rules.ts";

test.each([
  ["Olivia Dean: Tiny Desk Concert", 1295, "desk"],
  [
    "Sierra Leone's Refugee All Stars: NPR Music Tiny Desk Concert:",
    1016,
    "desk",
  ],
  ["The Prettiots: NPR Music Tiny Desk Concerts", 573, "desk"],
  ["Lianne La Havas: Tiny Desk (Home) Concert", 900, "home"],
  ["Jeru The Damaja: Tiny Desk Home Concert", 939, "home"],
  ["Mountain Man: Tiny Desk Family Hour", 564, "family_hour"],
  ["Leikeli47: Tiny Desk Family Hour", 218, "family_hour"],
  ["NMIXX: Tiny Desk Korea", 1569, "international"],
  ["Fujii Kaze: Tiny Desk Concerts JAPAN", 1763, "international"],
  ["Tiny Desk Brasil: João Gomes", 1207, "international"],
  [
    "Yo La Tengo: NPR Music Tiny Desk Concert From The Archives",
    913,
    "archive",
  ],
  [
    "Tiny Desk Contest Top Shelf 2026: Episode 5 with Tierra Whack",
    1981,
    "talk",
  ],
])("%s is %s seconds long and has a clear type", (title, duration, type) => {
  expect(typeFromTitle(title, duration)).toBe(type);
});

test.each([
  ["Moby: NPR Music Tiny Desk Concert", 225],
  ["Bob Boilen's Favorite Tiny Desk Concert", 62],
  ["Cardi B: Tiny Desk Concert", 0],
  ["Tarta Relena: Tiny Desk x globalFEST", 1234],
  ["Tiny Desk Meets SXSW: Maxo Kream", 1042],
  ["Tiny Desk Contest Family Hour", 4689],
  ["Larry June Tiny Desk Merch Capsule", 17],
  ["Announcing Tiny Desk Korea", 30],
])("%s needs the model", (title, duration) => {
  expect(typeFromTitle(title, duration)).toBeNull();
});

test.each([
  ["Olivia Dean: Tiny Desk Concert", "Olivia Dean"],
  ["Tiny Desk Brasil: João Gomes", "João Gomes"],
  ["Tiny Desk Meets SXSW: Maxo Kream", "Maxo Kream"],
  ["Neffy, 2021 Tiny Desk Contest Winner: Tiny Desk Concert", "Neffy"],
  ["Ben Williams, NPR Tiny Desk Concert", "Ben Williams"],
  ["Youth Lagoon NPR Music Tiny Desk Concert", "Youth Lagoon"],
  ["Jason Vieaux Tiny Desk Concert at NPR Music", "Jason Vieaux"],
  [
    'Steve Riley And The Mamou Playboys" NPR Music Tiny Desk Concert',
    "Steve Riley And The Mamou Playboys",
  ],
  ["Meet the 2026 Tiny Desk Contest Community", null],
])("the artist of %s is %s", (title, artist) => {
  expect(artistFromTitle(title)).toBe(artist);
});
