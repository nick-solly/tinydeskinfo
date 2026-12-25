export type Facet = "genre" | "instrument";

export type Tag = {
  id: string;
  label: string;
  facet: Facet;
  /** Id of the broad tag. A broad tag points to itself. */
  broad: string;
};

/** Broad label, then its specific labels. */
const GENRES: Record<string, string[]> = {
  Rock: ["Indie rock", "Alternative", "Punk", "Metal", "Psychedelic"],
  Pop: ["Indie pop", "Synth-pop", "K-pop"],
  "Hip-hop": [],
  "R&B and soul": ["R&B", "Soul", "Neo-soul", "Funk"],
  Jazz: ["Vocal jazz", "Big band", "Jazz fusion"],
  Classical: ["Chamber", "Choral", "Opera", "Contemporary classical"],
  "Folk and Americana": [
    "Singer-songwriter",
    "Americana",
    "Bluegrass",
    "Celtic",
  ],
  Country: [],
  Blues: [],
  Electronic: ["House", "Ambient"],
  Latin: [
    "Salsa",
    "Cumbia",
    "Reggaeton",
    "Regional Mexican",
    "Bossa nova",
    "Samba",
    "Son cubano",
    "Tango",
    "Latin pop",
  ],
  Gospel: [],
  Reggae: ["Dancehall", "Ska", "Dub"],
  African: ["Afrobeats", "Afrobeat", "Amapiano", "Highlife", "Desert blues"],
  "Global traditional": [
    "Flamenco",
    "Fado",
    "Klezmer",
    "Balkan",
    "Arabic",
    "Gnawa",
    "Indian classical",
  ],
  Experimental: [],
  "Musical theatre": [],
};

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

function toTags(facet: Facet, groups: Record<string, string[]>): Tag[] {
  return Object.entries(groups).flatMap(([broadLabel, labels]) => {
    const broad = toId(broadLabel);
    return [broadLabel, ...labels].map((label) => ({
      id: toId(label),
      label,
      facet,
      broad,
    }));
  });
}

export const TAGS: Tag[] = [
  ...toTags("genre", GENRES),
  ...toTags("instrument", INSTRUMENTS),
];

const TAGS_BY_ID = new Map(TAGS.map((tag) => [tag.id, tag]));

export function findTag(id: string): Tag | undefined {
  return TAGS_BY_ID.get(id);
}
