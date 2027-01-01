"use client";

import { useEffect, useState } from "react";

import { Button } from "~/app/_components/ui/button";
import { Input } from "~/app/_components/ui/input";
import { useFavourites } from "~/app/_components/useFavourites";
import { type SharedList, sharedHash } from "~/lib/favourites";
import { formatConcerts } from "~/lib/format";

/** The text above the favourites of this browser. */
export function FavouritesNote() {
  const favourites = useFavourites();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      {favourites === null ? (
        <p>Your browser does not allow this site to save favourites.</p>
      ) : favourites.length === 0 ? (
        <p>
          No favourites yet. Press the heart on a concert to save it. Favourites
          are saved only in this browser.
        </p>
      ) : (
        <>
          <p>Saved only in this browser. Copy the link to keep a copy.</p>
          <CopyLink ids={favourites} />
        </>
      )}
    </div>
  );
}

function CopyLink({ ids }: { ids: string[] }) {
  const [state, setState] = useState<"ready" | "copied" | "failed">("ready");

  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("ready"), 3000);
    return () => clearTimeout(timer);
  }, [state]);

  const link = () =>
    `${window.location.origin}/${sharedHash({ ids, count: ids.length })}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link());
      setState("copied");
    } catch {
      setState("failed");
    }
  };

  if (state === "failed") {
    return (
      <label className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        Copy this link:
        <Input
          readOnly
          value={link()}
          onFocus={(event) => event.target.select()}
          className="min-w-40 flex-1"
        />
      </label>
    );
  }
  return (
    <Button variant="outline" size="sm" onClick={copy}>
      <span aria-live="polite">
        {state === "copied" ? "Link copied" : "Copy link to my favourites"}
      </span>
    </Button>
  );
}

type SharedNoteProps = {
  shared: SharedList;
  /** How many of the concerts are on the site now. */
  onSite: number;
  onAdd: () => void;
  onShowAll: () => void;
};

/** The text above the concerts from a link. */
export function SharedNote({
  shared: { ids, count },
  onSite,
  onAdd,
  onShowAll,
}: SharedNoteProps) {
  const favourites = useFavourites();
  const hasAll = ids.every((id) => favourites?.includes(id));
  return (
    <div className="grid gap-2 rounded-md border bg-background p-3 text-sm">
      <p className="font-semibold">{formatConcerts(ids.length)} from a link</p>
      {ids.length < count && (
        <p>
          This link is incomplete. It has {ids.length} of{" "}
          {formatConcerts(count)}.
        </p>
      )}
      {onSite < ids.length && (
        <p>
          {onSite} of {formatConcerts(ids.length)} are on this site now.
        </p>
      )}
      {favourites && ids.length > 0 && hasAll && (
        <p>All of these are already in your favourites.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {favourites && !hasAll && (
          <Button size="sm" onClick={onAdd}>
            Add to my favourites
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={onShowAll}>
          Show all concerts
        </Button>
      </div>
    </div>
  );
}
