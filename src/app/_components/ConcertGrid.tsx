"use client";

import { useEffect, useRef, useState } from "react";

import { ConcertCard } from "~/app/_components/ConcertCard";
import { type Concert } from "~/lib/browse";

const STEP = 60;

type ConcertGridProps = {
  concerts: Concert[];
  hrefFor: (id: string) => string;
  onOpen: (id: string) => void;
  /** The grid shows the favourites, and also those that the visitor just removed. */
  showsFavourites: boolean;
};

export function ConcertGrid({
  concerts,
  hrefFor,
  onOpen,
  showsFavourites,
}: ConcertGridProps) {
  const [count, setCount] = useState(STEP);
  const end = useRef<HTMLDivElement>(null);
  const hasMore = concerts.length > count;

  useEffect(() => {
    if (!hasMore || !end.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setCount(count + STEP);
      },
      // Adds the cards before the visitor reaches the end.
      { rootMargin: "800px" },
    );
    // Reports at once, so a new observer after each step also fills a very tall window.
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [count, hasMore]);

  return (
    <div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-3 xl:grid-cols-4">
        {concerts.slice(0, count).map((concert) => (
          <li key={concert.id} className="min-w-0">
            <ConcertCard
              concert={concert}
              href={hrefFor(concert.id)}
              onOpen={onOpen}
              fadeIfRemoved={showsFavourites}
            />
          </li>
        ))}
      </ul>
      <div ref={end} />
    </div>
  );
}
