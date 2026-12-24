import { USE_STILLS } from "./config.ts";

export type VideoImage = { name: string; base64: string };

/** For each image, the file names to try, largest first. */
const IMAGES = [
  { name: "thumbnail", files: ["maxresdefault", "sddefault", "hqdefault"] },
  { name: "still 1", files: ["maxres1", "sd1", "hq1"] },
  { name: "still 2", files: ["maxres2", "sd2", "hq2"] },
  { name: "still 3", files: ["maxres3", "sd3", "hq3"] },
];

/** Images stay in memory. They are never saved. Missing images are left out. */
export async function fetchImages(videoId: string): Promise<VideoImage[]> {
  const wanted = USE_STILLS ? IMAGES : IMAGES.slice(0, 1);
  const images = await Promise.all(
    wanted.map(async ({ name, files }) => {
      for (const file of files) {
        const response = await fetch(
          `https://i.ytimg.com/vi/${videoId}/${file}.jpg`,
          { signal: AbortSignal.timeout(15_000) },
        ).catch(() => null);
        if (response?.ok) {
          const bytes = Buffer.from(await response.arrayBuffer());
          return { name, base64: bytes.toString("base64") };
        }
      }
      return null;
    }),
  );
  return images.filter((image) => image !== null);
}
