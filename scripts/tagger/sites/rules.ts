/** The rules for links to artists' websites, without network or database. */

/** What the tagger learned when it opened a link. */
export type PageCheck = {
  result:
    /** The page belongs to the artist. */
    | "yes"
    /** It is about something else. Old domains often become betting sites or shops. */
    | "no"
    /** It has too little text to decide. */
    | "unclear"
    /** The site works, but refuses automatic visits. */
    | "refused"
    /** It does not load. */
    | "failed";
  note: string;
};

/** Whether visitors see the link after the check. */
export function isShownAfter(
  { result }: Pick<PageCheck, "result">,
  wasShown: boolean,
) {
  if (result === "yes") return true;
  if (result === "no" || result === "failed") return false;
  return wasShown;
}

const MAX_HIDDEN = 0.2;

/** When many links fail together, the cause is probably our network and not the websites. */
export function hidesTooMany(hidden: number, shown: number) {
  return hidden > shown * MAX_HIDDEN;
}

/** Accepts only web addresses with a public host name. The model and visitors' browsers use them. */
export function isPublicAddress(value: string) {
  if (!URL.canParse(value)) return false;
  const { protocol, hostname, username, password } = new URL(value);
  return (
    ["http:", "https:"].includes(protocol) &&
    !username &&
    !password &&
    // A name such as "example.com". URL writes each form of an IPv4 address as four numbers.
    /^([a-z0-9_-]+\.)+[a-z][a-z0-9-]+\.?$/.test(hostname) &&
    !/\.(localhost|local|internal)\.?$/.test(hostname)
  );
}

/**
 * The address in its full form. The parser also accepts "https:/example.com", but in a link on our site
 * a browser reads that as one of our own pages.
 */
export const fullAddress = (value: string) => new URL(value).href;

const hostOf = (address: string) =>
  new URL(address).hostname.replace(/^www\./, "");

/** Whether one host is the other, or a part of it: "shop.example.com" and "www.example.com". */
export function isSameSite(a: string, b: string) {
  const [first, second] = [hostOf(a), hostOf(b)];
  return (
    first === second ||
    first.endsWith(`.${second}`) ||
    second.endsWith(`.${first}`)
  );
}
