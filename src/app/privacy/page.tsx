import { type Metadata } from "next";

export const metadata: Metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <article className="mx-auto grid max-w-prose gap-4 lg:pt-6">
      <h2 className="text-2xl font-bold">Privacy</h2>
      <p>
        This site has no accounts, sets no cookies of its own and uses no
        analytics. Our hosting provider, Vercel, keeps standard server logs,
        which can include your IP address. We collect no other information about
        you. We do not sell information or share it with anyone else.
      </p>
      <p>
        If you mark favourites, the list is saved only in your browser, and we
        do not receive it. You can delete it by clearing the data for this site.
        Your browser may also delete it. A link to your favourites contains the
        list, so anyone with the link can see it.
      </p>
      <p>
        This site uses YouTube API Services to get and store public information
        about videos, such as titles, descriptions and view counts. It does not
        collect information about your YouTube account. The{" "}
        {/* YouTube's Developer Policies (III.A.2.c) name this address. */}
        <a
          href="http://www.google.com/policies/privacy"
          className="underline"
          target="_blank"
        >
          Google Privacy Policy
        </a>{" "}
        explains how Google uses data.
      </p>
      <p>
        Pictures and videos on this site come from YouTube. When you open a page
        with concerts, your browser loads pictures from Google, so Google
        receives your IP address. When you open a concert, your browser also
        loads the YouTube player, in YouTube&apos;s privacy-enhanced mode. If
        you play a video, YouTube can store information in your browser.
      </p>
      <p>
        By using this site, you agree to the{" "}
        <a
          href="https://www.youtube.com/t/terms"
          className="underline"
          target="_blank"
        >
          YouTube Terms of Service
        </a>
        .
      </p>
    </article>
  );
}
