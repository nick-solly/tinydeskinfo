import { type Concert } from "~/lib/browse";
import { formatDate, formatDuration, formatViews } from "~/lib/format";

type ConcertCardProps = {
  concert: Concert;
  href: string;
  onOpen: (id: string) => void;
};

export function ConcertCard({ concert, href, onOpen }: ConcertCardProps) {
  return (
    <a
      href={href}
      onClick={(event) => {
        // Let the browser open a new tab or window.
        if (event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        onOpen(concert.id);
      }}
      className="group block"
    >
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
        <span className="whitespace-nowrap">{formatDate(concert.date)}</span> ·{" "}
        <span className="whitespace-nowrap">
          {formatViews(concert.viewCount)}
        </span>
      </div>
    </a>
  );
}
