"use client";

import { useState } from "react";

import { Button } from "~/app/_components/ui/button";
import { type Concert } from "~/lib/browse";
import { formatDuration, formatViews } from "~/lib/format";

const STEP = 60;

type ConcertGridProps = {
  concerts: Concert[];
  hrefFor: (id: string) => string;
  onOpen: (id: string) => void;
};

export function ConcertGrid({ concerts, hrefFor, onOpen }: ConcertGridProps) {
  const [count, setCount] = useState(STEP);

  return (
    <div className="grid gap-8">
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-3 xl:grid-cols-4">
        {concerts.slice(0, count).map((concert) => (
          <li key={concert.id} className="min-w-0">
            <a
              href={hrefFor(concert.id)}
              onClick={(event) => {
                // Let the browser open a new tab or window.
                if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                event.preventDefault();
                onOpen(concert.id);
              }}
              className="group block"
            >
              <Card concert={concert} />
            </a>
          </li>
        ))}
      </ul>
      {concerts.length > count && (
        <Button
          variant="outline"
          className="justify-self-center"
          onClick={() => setCount(count + STEP)}
        >
          Show more
        </Button>
      )}
    </div>
  );
}

function Card({ concert }: { concert: Concert }) {
  return (
    <>
      <div className="relative">
        {/* YouTube already sends a small picture, so Vercel does not need to process it. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`https://i.ytimg.com/vi/${concert.id}/mqdefault.jpg`}
          alt=""
          width={320}
          height={180}
          loading="lazy"
          className="aspect-video w-full rounded-md bg-muted object-cover"
        />
        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1 text-xs text-white">
          {formatDuration(concert.duration)}
        </span>
      </div>
      <div className="mt-2 truncate font-semibold group-hover:underline">
        {concert.artistName ?? concert.title}
      </div>
      <div className="text-sm text-muted-foreground">
        {concert.date.slice(0, 4)} · {formatViews(concert.viewCount)}
      </div>
    </>
  );
}
