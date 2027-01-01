import { type Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import cartoon from "./nick-tiny-desk.png";

export const metadata: Metadata = { title: "About" };

export default function About() {
  return (
    <article className="mx-auto grid max-w-prose gap-4 lg:max-w-6xl lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-x-10 lg:pt-6">
      <h2 className="text-2xl font-bold lg:col-span-2">About</h2>
      <figure>
        <Image
          src={cartoon}
          alt="Cartoon of Nick behind the desk of the Tiny Desk set, with a microphone and shelves full of records and toys."
          sizes="(min-width: 1280px) 667px, (min-width: 1024px) 571px, (min-width: 640px) 690px, calc(100vw - 2rem)"
          loading="eager"
          fetchPriority="high"
          className="h-auto w-full rounded-md"
        />
        {/* In one column, the caption looks like the first line of the text below it. */}
        <figcaption className="mt-2 hidden text-sm lg:block">
          My own Tiny Desk set. NPR has not called yet.
        </figcaption>
      </figure>
      <div className="grid content-start gap-4">
        <p>
          Hi, I&apos;m Nick and I&apos;ve been a fan of NPR&apos;s Tiny Desk
          concerts for the last few years. The quality of the artists they
          select and then the recordings they produce are both incredibly high,
          and the series has introduced me to a lot of music I would never have
          found on my own.
        </p>
        <p>
          Unfortunately YouTube isn&apos;t great for exploring them. Search
          doesn&apos;t help much unless you know what you want, and sometimes
          you can just get caught up by the algorithm in the same set of videos.
          So I made this site, where you can look through the concerts by genre,
          instrument and more, and hopefully find something new!
        </p>
        <Link href="/" className="justify-self-start underline">
          Browse the concerts
        </Link>
      </div>
    </article>
  );
}
