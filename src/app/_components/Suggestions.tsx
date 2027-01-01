import { ConcertCard } from "~/app/_components/ConcertCard";
import { type Suggestion } from "~/lib/similar";

type SuggestionsProps = {
  suggestions: Suggestion[];
  hrefFor: (id: string) => string;
  onOpen: (id: string) => void;
};

/** The panel above the favourites. Its background and its small cards make it different from the grid. */
export function Suggestions({
  suggestions,
  hrefFor,
  onOpen,
}: SuggestionsProps) {
  return (
    <section
      aria-labelledby="suggestions"
      className="min-w-0 space-y-3 rounded-md border border-zinc-300 bg-zinc-200 p-4"
    >
      <div>
        <h2 id="suggestions" className="font-bold">
          More like your favourites
        </h2>
        {/* YouTube asks for a clear notice beside data that is not its own (III.E.4.h). */}
        <p className="text-sm">
          Chosen by this site from genres and instruments, not by YouTube.
        </p>
      </div>
      {/* One line that scrolls sideways, up to the edges of the panel. The vertical padding leaves space
      for the focus ring, which overflow would cut. */}
      <ul className="-mx-4 -my-1 flex gap-3 overflow-x-auto px-4 py-1">
        {suggestions.map(({ concert, like }) => (
          <li key={concert.id} className="min-w-28 max-w-52 flex-1 sm:min-w-36">
            <ConcertCard
              concert={concert}
              href={hrefFor(concert.id)}
              onOpen={onOpen}
              note={`Like ${like.artistName ?? like.title}`}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
