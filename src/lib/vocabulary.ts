export type Facet = "genre" | "instrument";

export type Tag = {
  id: string;
  label: string;
  facet: Facet;
  /** Id of the broad tag. A broad tag points to itself. */
  broad: string;
  /** Only for genres: what belongs to it. */
  includes?: string;
};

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
 * The lead singer. This broad tag stays next to its specific tags, because backing vocals or a choir do
 * not say whether there is a lead singer.
 */
export const LEAD_VOCALS = "vocals";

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

const genres = Object.entries(GENRES).map(([label, includes]): Tag => {
  const id = toId(label);
  return { id, label, facet: "genre", broad: id, includes };
});

const instruments = Object.entries(INSTRUMENTS).flatMap(
  ([broadLabel, labels]) =>
    [broadLabel, ...labels].map((label): Tag => ({
      id: toId(label),
      label,
      facet: "instrument",
      broad: toId(broadLabel),
    })),
);

export const TAGS: Tag[] = [...genres, ...instruments];

const TAGS_BY_ID = new Map(TAGS.map((tag) => [tag.id, tag]));

export function findTag(id: string): Tag | undefined {
  return TAGS_BY_ID.get(id);
}
