export type Facet = "genre" | "instrument";

export type Tag = {
  id: string;
  label: string;
  facet: Facet;
  /** Only for genres: what belongs to it. */
  includes?: string;
};

/** "Keys" with "Piano", "Organ" and so on. Genres and "Drums" have no specific tags. */
export type TagGroup = { broad: Tag; specific: Tag[] };

/** Genres have one level. The text says what belongs to the genre, and helps the model to choose. */
const GENRES: Record<string, string> = {
  Rock: "indie rock, alternative, punk, metal, psychedelic",
  Pop: "indie pop, synth-pop, K-pop",
  "Hip-hop": "rap, trap",
  "R&B and soul": "R&B, soul, neo-soul, funk",
  Jazz: "vocal jazz, big band, fusion",
  Classical: "chamber, choral, opera, contemporary classical",
  "Folk and Americana": "folk, bluegrass, Celtic, acoustic singer-songwriters",
  Country: "classic and modern country, honky-tonk",
  Blues: "electric and acoustic blues",
  Electronic: "house, techno, ambient",
  Latin: "salsa, cumbia, reggaeton, regional Mexican, bossa nova, Latin pop",
  Gospel: "gospel and other church music",
  Reggae: "dancehall, ska, dub",
  African: "Afrobeats, Afrobeat, amapiano, highlife, desert blues",
  "Global traditional":
    "traditional music that no other genre covers, such as Persian, Arabic, Indian classical, flamenco, klezmer",
  Experimental: "avant-garde, noise, sound art",
  "Musical theatre": "songs from musicals",
};

/**
 * The lead singer. The only broad tag that its specific tags do not imply: backing vocals or a choir do
 * not say whether there is a lead singer.
 */
const LEAD_VOCALS = "vocals";

/** Broad label, then its specific labels. */
const INSTRUMENTS: Record<string, string[]> = {
  Vocals: ["Backing vocals", "Choir"],
  "Guitar family": [
    "Acoustic guitar",
    "Electric guitar",
    "Pedal steel",
    "Lap steel",
    "Banjo",
    "Mandolin",
    "Ukulele",
  ],
  Bass: ["Electric bass", "Upright bass"],
  Drums: [],
  Percussion: [
    "Congas",
    "Cajon",
    "Tabla",
    "Washboard",
    "Vibraphone",
    "Marimba",
  ],
  Keys: ["Piano", "Electric piano", "Organ", "Synthesizer", "Accordion"],
  Strings: ["Violin", "Viola", "Cello", "Harp"],
  Brass: ["Trumpet", "Trombone", "French horn", "Tuba"],
  Woodwind: ["Saxophone", "Flute", "Clarinet", "Oboe", "Bassoon", "Harmonica"],
  "Electronic instruments": ["Turntables", "Sampler", "Laptop", "Drum machine"],
  "Traditional instruments": [
    "Kora",
    "Balafon",
    "Ngoni",
    "Mbira",
    "Sitar",
    "Oud",
    "Qanun",
    "Ney",
    "Charango",
    "Cuatro",
    "Tres",
    "Bajo sexto",
    "Erhu",
    "Koto",
    "Pipa",
    "Gayageum",
  ],
};

/**
 * "R&B and soul" becomes "r-and-b-and-soul".
 *
 * The ids are stored in the database, so changing a label needs a data migration.
 */
function toId(label: string) {
  return label
    .toLowerCase()
    .replaceAll("&", "-and-")
    .replaceAll(/[^a-z]+/g, "-");
}

const genres = Object.entries(GENRES).map(([label, includes]): TagGroup => ({
  broad: { id: toId(label), label, facet: "genre", includes },
  specific: [],
}));

const instrument = (label: string): Tag => ({
  id: toId(label),
  label,
  facet: "instrument",
});
const instruments = Object.entries(INSTRUMENTS).map(
  ([label, labels]): TagGroup => ({
    broad: instrument(label),
    specific: labels.map(instrument),
  }),
);

const GROUPS = [...genres, ...instruments];

export const TAGS: Tag[] = GROUPS.flatMap(({ broad, specific }) => [
  broad,
  ...specific,
]);

const TAGS_BY_ID = new Map(TAGS.map((tag) => [tag.id, tag]));

/** From the id of each specific tag to the id of its broad tag. */
const BROAD_IDS = new Map(
  GROUPS.flatMap(({ broad, specific }) =>
    specific.map((tag) => [tag.id, broad.id]),
  ),
);

export function findTag(id: string): Tag | undefined {
  return TAGS_BY_ID.get(id);
}

export function tagGroups(facet: Facet): TagGroup[] {
  return GROUPS.filter(({ broad }) => broad.facet === facet);
}

/**
 * The tags, and the broad tags that they imply: an electric guitar is also a guitar. Backing vocals or a
 * choir do not imply a lead singer.
 */
export function withBroadTags(ids: string[]): Set<string> {
  const all = new Set(ids);
  for (const id of ids) {
    const broad = BROAD_IDS.get(id);
    if (broad && broad !== LEAD_VOCALS) all.add(broad);
  }
  return all;
}

/** True if one of the other tags already says it. "Keys" adds nothing beside "Piano". */
export function addsNothing(id: string, others: string[]): boolean {
  return (
    id !== LEAD_VOCALS && others.some((other) => BROAD_IDS.get(other) === id)
  );
}

/** The tags of a concert in the order of the vocabulary, without those that add nothing. */
export function tagsToShow(ids: string[]): Tag[] {
  return TAGS.filter(({ id }) => ids.includes(id) && !addsNothing(id, ids));
}
