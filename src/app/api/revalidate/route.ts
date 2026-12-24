import { revalidateTag } from "next/cache";
import { type NextRequest, NextResponse } from "next/server";

import { env } from "~/env";
import { VIDEOS_CACHE_TAG } from "~/lib/videos";

export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (auth !== `Bearer ${env.REVALIDATE_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  revalidateTag(VIDEOS_CACHE_TAG, { expire: 0 });
  return NextResponse.json({ revalidated: true, tag: VIDEOS_CACHE_TAG });
}
