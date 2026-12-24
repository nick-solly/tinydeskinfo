import { buildParams } from "./prompt.ts";
import type { VideoImage } from "./images.ts";
import type { ModelRequest } from "./model.ts";
import { decidedType, inputHash, type Candidate } from "./store.ts";

export type FetchImages = (videoId: string) => Promise<VideoImage[]>;

const VIDEOS_AT_ONCE = 8;

/** The key holds the video id and the hash of the input that the model saw. */
export function toKey(candidate: Candidate) {
  return `${candidate.video.id}_${inputHash(candidate.video)}`;
}

export function fromKey(key: string) {
  return { videoId: key.slice(0, 11), hash: key.slice(12) };
}

/**
 * Fetches images for a few videos at a time, only when the next requests are needed. A video whose
 * images cannot be downloaded gets no request.
 */
export async function* buildRequests(
  model: string,
  candidates: Candidate[],
  fetchImages: FetchImages,
  onFailure: (videoId: string, error: unknown) => void,
): AsyncGenerator<ModelRequest> {
  for (let i = 0; i < candidates.length; i += VIDEOS_AT_ONCE) {
    const requests = await Promise.all(
      candidates.slice(i, i + VIDEOS_AT_ONCE).map(async (candidate) => {
        const { video } = candidate;
        try {
          const images = await fetchImages(video.id);
          const type = decidedType(candidate);
          return {
            key: toKey(candidate),
            params: buildParams(model, video, type, images),
          };
        } catch (error) {
          onFailure(video.id, error);
          return null;
        }
      }),
    );
    yield* requests.filter((request) => request !== null);
  }
}
