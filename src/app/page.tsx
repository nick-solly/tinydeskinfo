import { Suspense } from "react";

import { Browse, BrowseView } from "~/app/_components/Browse";
import { EMPTY_VIEW } from "~/lib/browse";
import { getConcerts } from "~/lib/concerts";

export default async function Home() {
  const concerts = await getConcerts();

  // This page is static, so only the browser knows the filters in the URL. The fallback puts the
  // unfiltered page in the first HTML.
  return (
    <Suspense fallback={<BrowseView concerts={concerts} view={EMPTY_VIEW} />}>
      <Browse concerts={concerts} />
    </Suspense>
  );
}
