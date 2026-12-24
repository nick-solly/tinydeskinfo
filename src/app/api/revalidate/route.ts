import { revalidatePath } from "next/cache";
import { type NextRequest, NextResponse } from "next/server";

import { env } from "~/env";

export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (auth !== `Bearer ${env.REVALIDATE_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // The home page is the only page that shows videos. Add any new one here.
  revalidatePath("/");
  return NextResponse.json({ revalidated: true });
}
