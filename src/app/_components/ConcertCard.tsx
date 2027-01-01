import { FavouriteHeart } from "~/app/_components/FavouriteButton";
import { useIsFavourite } from "~/app/_components/useFavourites";
import { type Concert } from "~/lib/browse";
import { formatDate, formatDuration, formatViews } from "~/lib/format";
import { cn } from "~/lib/utils";

type ConcertCardProps = {
  concert: Concert;
  href: string;
  onOpen: (id: string) => void;
  /** From the `lg` width, the text is beside the picture and not below it. */
  asRow?: boolean;
  /** Shown in place of the date and the views. */
  note?: string;
  /** Fades the picture if the visitor removed the concert from the favourites. */
  fadeIfRemoved?: boolean;
};

export function ConcertCard({
  concert,
  href,
  onOpen,
  asRow = false,
  note,
  fadeIfRemoved = false,
}: ConcertCardProps) {
  const isRemoved = useIsFavourite(concert.id) === false && fadeIfRemoved;
  return (
    <div className="relative">
      <a
        href={href}
        onClick={(event) => {
          // Let the browser open a new tab or window.
          if (event.ctrlKey || event.metaKey || event.shiftKey) return;
          event.preventDefault();
          onOpen(concert.id);
        }}
        className={cn(
          "group block",
          asRow &&
            "lg:grid lg:grid-cols-[8.5rem_minmax(0,1fr)] lg:items-start lg:gap-3",
        )}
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
            className={cn(
              "aspect-video w-full rounded-md bg-muted object-cover",
              // Not the text, because it must stay easy to read.
              isRemoved && "opacity-40",
            )}
          />
          <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1 text-xs text-white">
            {formatDuration(concert.duration)}
          </span>
        </div>
        <div className={cn("mt-2", asRow && "lg:mt-0")}>
          <div
            className={cn(
              "truncate font-semibold group-hover:underline",
              asRow && "lg:line-clamp-2 lg:whitespace-normal",
            )}
          >
            {concert.artistName ?? concert.title}
          </div>
          {note ? (
            <div className="line-clamp-2 break-words text-sm">{note}</div>
          ) : (
            <div className="text-sm text-muted-foreground">
              <span className="whitespace-nowrap">
                {formatDate(concert.date)}
              </span>{" "}
              ·{" "}
              <span className="whitespace-nowrap">
                {formatViews(concert.viewCount)}
              </span>
            </div>
          )}
        </div>
      </a>
      {/* Beside the link and not inside it, because a link cannot contain a button. */}
      <FavouriteHeart
        concert={concert}
        className={cn(
          "right-1.5 top-1.5",
          // The picture is 8.5rem wide here, and the heart is 2rem wide.
          asRow && "lg:left-[6.125rem] lg:right-auto",
        )}
      />
    </div>
  );
}
