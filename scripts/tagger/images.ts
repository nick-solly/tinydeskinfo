import { USE_STILLS } from "./config.ts";

export type VideoImage = { name: string; base64: string };

/** For each image, the file names to try, largest first. */
const IMAGES = [
  { name: "thumbnail", files: ["maxresdefault", "sddefault", "hqdefault"] },
  { name: "still 1", files: ["maxres1", "sd1", "hq1"] },
  { name: "still 2", files: ["maxres2", "sd2", "hq2"] },
  { name: "still 3", files: ["maxres3", "sd3", "hq3"] },
];

/** Waits before the 2nd and 3rd attempt. */
const RETRY_WAITS_MS = [2_000, 4_000];

/** Returns the image as base64, or null when YouTube has no such file (404). */
async function fetchImage(url: string): Promise<string | null> {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(15_000),
      });
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new Error(`YouTube returned ${response.status} for ${url}`);
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      return bytes.toString("base64");
    } catch (error) {
      if (attempt === RETRY_WAITS_MS.length) throw error;
      await new Promise((resolve) =>
        setTimeout(resolve, RETRY_WAITS_MS[attempt]),
      );
    }
  }
}

/**
 * Images stay in memory and are never saved. Missing images are left out.
 * It throws when YouTube does not answer, so that a video is not tagged
 * without its images by accident.
 */
export async function fetchImages(videoId: string): Promise<VideoImage[]> {
  const wanted = USE_STILLS ? IMAGES : IMAGES.slice(0, 1);
  const images = await Promise.all(
    wanted.map(async ({ name, files }) => {
      for (const file of files) {
        const base64 = await fetchImage(
          `https://i.ytimg.com/vi/${videoId}/${file}.jpg`,
        );
        if (base64 !== null) return { name, base64 };
      }
      return null;
    }),
  );
  return images.filter((image) => image !== null);
}
