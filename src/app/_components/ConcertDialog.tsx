"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";

import { ConcertCard } from "~/app/_components/ConcertCard";
import { Modal } from "~/app/_components/Modal";
import { Button } from "~/app/_components/ui/button";
import { type Concert, tagsToShow } from "~/lib/browse";
import { formatDate, formatDuration, formatViews } from "~/lib/format";
import { cn } from "~/lib/utils";
import { type Tag } from "~/lib/vocabulary";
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

  return (
    <Modal
      title={concert.artistName ?? concert.title}
      onClose={onClose}
      className="sm:m-auto sm:h-auto sm:max-h-[90dvh] sm:max-w-4xl sm:rounded-lg"
    >
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${concert.id}`}
        title={concert.title}
        allow="clipboard-write; encrypted-media; fullscreen; picture-in-picture; web-share"
        // YouTube refuses to play without the address of this site.
        referrerPolicy="strict-origin-when-cross-origin"
        className="aspect-video w-full bg-black"
      />
      <div className="grid gap-4 p-4 sm:p-6">
        <p className="text-sm text-muted-foreground">
          {formatDate(concert.date)} · {formatViews(concert.viewCount)} ·{" "}
          {formatDuration(concert.duration)} ·{" "}
          <a
            href={`https://www.youtube.com/watch?v=${concert.id}`}
            target="_blank"
            className="underline"
          >
            Watch on YouTube
          </a>
        </p>
        <TagList
          tags={tags.filter(({ facet }) => facet === "genre")}
          onTag={onTag}
        />
        <TagList
          tags={tags.filter(({ facet }) => facet === "instrument")}
          onTag={onTag}
        />
        {!concert.instrumentsComplete && (
          <p className="text-sm text-muted-foreground">
            This list of instruments may be incomplete.
          </p>
        )}
        {similar.length > 0 && (
          <section className="min-w-0 space-y-3 border-y py-4">
            <div>
              <h3 className="font-bold">More like this</h3>
              {/* YouTube asks for a clear notice beside data that is not its own (III.E.4.h). */}
              <p className="text-sm text-muted-foreground">
                Chosen by this site from genres and instruments, not by YouTube.
              </p>
            </div>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
              {similar.map((other) => (
                <li key={other.id} className="min-w-0">
                  <ConcertCard
                    concert={other}
                    href={hrefFor(other.id)}
                    onOpen={onOpen}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
        <Description id={concert.id} />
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
    <ul className="flex flex-wrap gap-2">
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
        className="flex items-center gap-1 text-sm font-semibold hover:underline"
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
