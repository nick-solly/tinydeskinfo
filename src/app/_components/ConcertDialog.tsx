"use client";

import { ChevronDown, Globe, SquarePlay } from "lucide-react";
import { useState } from "react";

import { ButtonLabel } from "~/app/_components/ButtonLabel";
import { ConcertCard } from "~/app/_components/ConcertCard";
import { FavouriteButton } from "~/app/_components/FavouriteButton";
import { Modal } from "~/app/_components/Modal";
import { Button } from "~/app/_components/ui/button";
import { type Concert } from "~/lib/browse";
import { formatDate, formatDuration, formatViews } from "~/lib/format";
import { cn } from "~/lib/utils";
import { type Tag, tagsToShow } from "~/lib/vocabulary";
import { api } from "~/trpc/react";

type ConcertDialogProps = {
  concert: Concert;
  similar: Concert[];
  hrefFor: (id: string) => string;
  onOpen: (id: string) => void;
  onClose: () => void;
  onTag: (id: string) => void;
};

export function ConcertDialog({
  concert,
  similar,
  hrefFor,
  onOpen,
  onClose,
  onTag,
}: ConcertDialogProps) {
  const tags = tagsToShow(concert.tags);
  const hasSimilar = similar.length > 0;

  return (
    <Modal
      title={concert.artistName ?? concert.title}
      onClose={onClose}
      className={cn(
        // The top edge is fixed, so that the player does not move when the description opens.
        "sm:mx-auto sm:mb-auto sm:mt-[5dvh] sm:h-fit sm:max-h-[90dvh] sm:max-w-4xl sm:rounded-lg",
        hasSimilar && "lg:max-w-6xl",
      )}
    >
      {/* Only CSS moves the similar concerts, because a player that React moves starts again. The last
      row takes the free height, so that a long list leaves no gaps in the left column. */}
      <div
        className={cn(
          hasSimilar &&
            "lg:grid lg:grid-cols-[minmax(0,1fr)_23.25rem] lg:grid-rows-[auto_auto_1fr]",
        )}
      >
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${concert.id}`}
          title={concert.title}
          allow="clipboard-write; encrypted-media; fullscreen; picture-in-picture; web-share"
          // YouTube refuses to play without the address of this site.
          referrerPolicy="strict-origin-when-cross-origin"
          className="aspect-video w-full bg-black lg:col-start-1"
        />
        <div className="grid gap-4 p-4 sm:px-6 lg:col-start-1">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <p className="text-sm text-muted-foreground">
              {formatDate(concert.date)} · {formatViews(concert.viewCount)} ·{" "}
              {formatDuration(concert.duration)}
            </p>
            {/* On a phone, the buttons share the full width. The small spaces keep them beside a long date
            line on a laptop, also with the text "Remove from favourites". */}
            <div className="flex gap-2 max-sm:w-full [&>*]:gap-1.5 [&>*]:px-2.5 max-sm:[&>*]:flex-1 max-sm:[&>*]:px-2">
              <Button variant="outline" size="sm" asChild>
                <a
                  href={`https://www.youtube.com/watch?v=${concert.id}`}
                  target="_blank"
                >
                  <SquarePlay />
                  <ButtonLabel full="Watch on YouTube" short="YouTube" />
                </a>
              </Button>
              {concert.website && (
                <Button variant="outline" size="sm" asChild>
                  <a href={concert.website} target="_blank">
                    <Globe />
                    <ButtonLabel full="Visit website" short="Website" />
                  </a>
                </Button>
              )}
              <FavouriteButton id={concert.id} />
            </div>
          </div>
          {tags.length > 0 && (
            // On a phone, one line that scrolls sideways, up to the edges of the screen. The vertical
            // padding leaves space for the focus ring, which overflow would cut.
            <div className="-mx-4 -my-1 flex gap-2 overflow-x-auto px-4 py-1 sm:m-0 sm:grid sm:gap-4 sm:overflow-visible sm:p-0">
              {(["vibe", "genre", "instrument"] as const).map((facet) => (
                <TagList
                  key={facet}
                  tags={tags.filter((tag) => tag.facet === facet)}
                  onTag={onTag}
                />
              ))}
            </div>
          )}
          {!concert.instrumentsComplete && (
            <p className="text-sm text-muted-foreground">
              This list of instruments may be incomplete.
            </p>
          )}
        </div>
        {hasSimilar && (
          <section className="mx-4 space-y-3 border-y py-4 sm:mx-6 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:mx-0 lg:border-y-0 lg:border-l lg:px-4">
            <div>
              <h3 className="font-bold">More like this</h3>
              {/* YouTube asks for a clear notice beside data that is not its own (III.E.4.h). */}
              <p className="text-sm text-muted-foreground">
                Chosen by this site from genres, vibes and instruments, not by
                YouTube.
              </p>
            </div>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-1 lg:gap-y-3">
              {similar.map((other) => (
                <li key={other.id} className="min-w-0">
                  <ConcertCard
                    concert={other}
                    href={hrefFor(other.id)}
                    onOpen={onOpen}
                    asRow
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="p-4 sm:px-6 lg:col-start-1 lg:pt-0">
          <Description id={concert.id} />
        </div>
      </div>
    </Modal>
  );
}

function TagList({
  tags,
  onTag,
}: {
  tags: Tag[];
  onTag: (id: string) => void;
}) {
  if (tags.length === 0) return null;
  return (
    <ul className="flex shrink-0 gap-2 sm:flex-wrap">
      {tags.map(({ id, label }) => (
        <li key={id}>
          <button
            type="button"
            onClick={() => onTag(id)}
            className="rounded-full border px-3 py-0.5 text-sm hover:bg-accent"
          >
            {label}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Description({ id }: { id: string }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="space-y-3">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="-my-2 flex items-center gap-1 py-2 text-sm font-semibold hover:underline"
      >
        {isOpen ? "Hide description" : "Show description"}
        <ChevronDown className={cn("size-4", isOpen && "rotate-180")} />
      </button>
      {/* Not rendered while it is closed, so it loads only for visitors who want it. */}
      {isOpen && <DescriptionText id={id} />}
    </div>
  );
}

function DescriptionText({ id }: { id: string }) {
  const { data, isError, isFetching, refetch } = api.video.description.useQuery(
    { id },
    { staleTime: Infinity, retry: 1 },
  );

  if (data !== undefined) {
    return <p className="whitespace-pre-line break-words text-sm">{data}</p>;
  }
  if (isError && !isFetching) {
    return (
      <p className="flex items-center gap-3 text-sm">
        The description did not load.
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          Try again
        </Button>
      </p>
    );
  }
  return (
    <p className="text-sm text-muted-foreground">Loading the description...</p>
  );
}
