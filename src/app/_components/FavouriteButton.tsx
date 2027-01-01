"use client";

import { Heart } from "lucide-react";

import { ButtonLabel } from "~/app/_components/ButtonLabel";
import { Button } from "~/app/_components/ui/button";
import {
  changeFavourites,
  useIsFavourite,
} from "~/app/_components/useFavourites";
import { type Concert } from "~/lib/browse";
import { toggleFavourite } from "~/lib/favourites";
import { cn } from "~/lib/utils";

const toggle = (id: string) =>
  changeFavourites((ids) => toggleFavourite(ids, id));

type FavouriteHeartProps = {
  concert: Pick<Concert, "id" | "title" | "artistName">;
  className?: string;
};

/** The heart on the picture of a card. */
export function FavouriteHeart({ concert, className }: FavouriteHeartProps) {
  const isFavourite = useIsFavourite(concert.id);
  if (isFavourite === null) return null;
  return (
    <button
      type="button"
      aria-label={`Favourite: ${concert.artistName ?? concert.title}`}
      aria-pressed={isFavourite}
      onClick={() => toggle(concert.id)}
      className={cn(
        // "before" makes the area for a finger larger than the circle.
        "absolute rounded-full bg-black/60 p-2 text-white before:absolute before:-inset-1.5 hover:bg-black/80",
        className,
      )}
    >
      <Heart className={cn("size-4", isFavourite && "fill-current")} />
    </button>
  );
}

/** The button with text in the concert window. */
export function FavouriteButton({ id }: { id: string }) {
  const isFavourite = useIsFavourite(id);
  if (isFavourite === null) return null;
  return (
    <Button variant="outline" size="sm" onClick={() => toggle(id)}>
      <Heart className={cn(isFavourite && "fill-current")} />
      <ButtonLabel
        full={isFavourite ? "Remove from favourites" : "Add to favourites"}
        short="Favourite"
      />
    </Button>
  );
}
