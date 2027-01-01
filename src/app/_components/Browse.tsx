"use client";

import { Dices, Heart, SlidersHorizontal, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { ConcertDialog } from "~/app/_components/ConcertDialog";
import { ConcertGrid } from "~/app/_components/ConcertGrid";
import { FavouritesNote, SharedNote } from "~/app/_components/FavouritesNote";
import { Filters } from "~/app/_components/Filters";
import { Footer } from "~/app/_components/Footer";
import { Modal } from "~/app/_components/Modal";
import { Suggestions } from "~/app/_components/Suggestions";
import { Button } from "~/app/_components/ui/button";
import { Input } from "~/app/_components/ui/input";
import {
  changeFavourites,
  useFavourites,
} from "~/app/_components/useFavourites";
import {
  browse,
  type Concert,
  countTags,
  EMPTY_VIEW,
  hasFilters,
  parseView,
  SIZES,
  SORTS,
  toggleTag,
  type View,
  viewUrl,
  yearsOf,
} from "~/lib/browse";
import { combineFavourites } from "~/lib/favourites";
import { formatConcerts } from "~/lib/format";
import { similarConcerts, suggestConcerts } from "~/lib/similar";
import { cn } from "~/lib/utils";
import { findTag } from "~/lib/vocabulary";

/**
 * How many steps back the grid is. Not set if the visitor came with a link to a concert, because then
 * there is no grid to go back to.
 */
function stepsFromGrid(): number | undefined {
  const state = window.history.state as { stepsFromGrid?: number } | null;
  return state?.stepsFromGrid;
}

/** For a link to favourites that a visitor opens while the site is already open in the tab. */
function subscribeToHash(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

/** The page for the filters in the URL. */
export function Browse({ concerts }: { concerts: Concert[] }) {
  const params = useSearchParams();
  // useSearchParams does not include the part after "#". pushState sends no event, but it changes
  // `params`, and then React reads the hash again.
  const hash = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash,
    () => "",
  );
  const view = useMemo(
    () => parseView(params, yearsOf(concerts), hash),
    [params, concerts, hash],
  );
  return <BrowseView concerts={concerts} view={view} />;
}

export function BrowseView({
  concerts,
  view,
}: {
  concerts: Concert[];
  view: View;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const favourites = useFavourites();
  // Everything that was a favourite since the visitor opened the favourites. A concert that they
  // remove stays in the grid with a faded picture, so that the grid does not move and they can press
  // the heart again.
  const [listed, setListed] = useState<string[]>([]);
  const nextListed = view.favourites
    ? combineFavourites(listed, favourites ?? [])
    : [];
  if (nextListed.length !== listed.length) setListed(nextListed);
  const top = useRef<HTMLDivElement>(null);
  const totals = useMemo(() => countTags(concerts), [concerts]);
  const years = useMemo(() => yearsOf(concerts), [concerts]);
  const result = useMemo(
    () => browse(concerts, view, listed),
    [concerts, view, listed],
  );
  const onSite = useMemo(
    () => new Set(concerts.map(({ id }) => id)),
    [concerts],
  );
  const countOnSite = (ids: string[]) =>
    ids.filter((id) => onSite.has(id)).length;

  const showFavourites = view.favourites && !view.shared;
  // The favourites when the visitor opened them. If there were none, the first ones that appear. So the
  // suggestions stay while the visitor presses hearts.
  const [basis, setBasis] = useState<string[]>([]);
  const nextBasis = !showFavourites
    ? []
    : basis.length > 0
      ? basis
      : (favourites ?? []).filter((id) => onSite.has(id));
  if (nextBasis.length !== basis.length) setBasis(nextBasis);
  const suggestions = useMemo(
    () => (basis.length > 0 ? suggestConcerts(concerts, basis) : []),
    [concerts, basis],
  );
  const showSuggestions =
    suggestions.length > 0 && !hasFilters({ ...view, favourites: false });

  const opened = concerts.find(({ id }) => id === view.concert);
  const similar = useMemo(
    () => (opened ? similarConcerts(concerts, opened) : []),
    [concerts, opened],
  );

  /** The URL is always up to date. `view` can be late, for example after two fast clicks. */
  const now = () =>
    parseView(
      new URLSearchParams(window.location.search),
      years,
      window.location.hash,
    );

  const change = (update: (view: View) => View) => {
    // The new result starts at the first cards again. Before pushState, so that Back also returns to
    // the top. Not if the top is visible, because the page would move under the mouse. On a large
    // screen, the sticky header can cover the top. On a small screen, the padding is "auto".
    const covered =
      parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) ||
      0;
    if (top.current && top.current.getBoundingClientRect().top < covered) {
      top.current.scrollIntoView({ behavior: "instant" });
    }
    window.history.pushState(null, "", viewUrl(update(now())));
  };

  const openConcert = (id: string, steps: number | undefined) => {
    // A second fast click must not add a second step.
    if (now().concert === id) return;
    window.history.pushState(
      { stepsFromGrid: steps },
      "",
      viewUrl({ ...now(), concert: id }),
    );
  };

  const openRandom = () => {
    // A second fast click would choose another concert and add a second step.
    if (now().concert !== null) return;
    const found = browse(concerts, now(), listed).concerts;
    const concert = found[Math.floor(Math.random() * found.length)];
    if (concert) openConcert(concert.id, 1);
  };

  const openSimilar = (id: string) => {
    const steps = stepsFromGrid();
    openConcert(id, steps === undefined ? undefined : steps + 1);
  };

  const closeConcert = () => {
    // The Back button already closed it.
    if (now().concert === null) return;
    const steps = stepsFromGrid();
    if (steps !== undefined) {
      window.history.go(-steps);
    } else {
      window.history.replaceState(
        null,
        "",
        viewUrl({ ...now(), concert: null }),
      );
    }
  };

  const showOnlyTag = (id: string) =>
    change(({ sort }) => ({ ...EMPTY_VIEW, sort, tags: [id] }));

  /** For a new tab. Without the concerts from a link, which can be a very long text on every card. */
  const hrefFor = (id: string) =>
    viewUrl({ ...view, shared: null, concert: id });

  const toggleFavourites = () =>
    change((view) => ({
      ...view,
      favourites: view.shared !== null || !view.favourites,
      shared: null,
    }));

  const addShared = () => {
    const { shared, sort } = now();
    if (!shared) return;
    changeFavourites((ids) => combineFavourites(ids, shared.ids));
    window.history.replaceState(
      null,
      "",
      viewUrl({ ...EMPTY_VIEW, sort, favourites: true }),
    );
  };

  const filters = (
    <Filters
      view={view}
      result={result}
      totals={totals}
      years={years}
      onChange={change}
    />
  );

  return (
    <div ref={top} className="flex scroll-mt-4 gap-8 lg:scroll-mt-0">
      {/* 4rem is the sticky header, so the panel fills the height below it at every scroll position. */}
      <aside className="hidden w-60 shrink-0 lg:sticky lg:top-16 lg:flex lg:max-h-[calc(100dvh-4rem)] lg:flex-col lg:self-start">
        <div className="min-h-0 overflow-y-auto overscroll-contain py-4">
          {filters}
        </div>
        {/* The footer of the page is hard to reach, because the grid adds cards above it. */}
        <Footer className="items-start border-t py-3 text-left text-xs" />
      </aside>
      <div className="grid min-w-0 flex-1 content-start gap-4 lg:py-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex w-full gap-2 sm:w-auto sm:flex-1">
            <Search
              search={view.search}
              onSearch={(search) =>
                // Not history.state: Next.js ignores a call that contains its own state.
                window.history.replaceState(
                  null,
                  "",
                  viewUrl({ ...now(), search }),
                )
              }
            />
            <Button
              variant="outline"
              aria-label="I'm feeling fortuitous"
              title="Open a random concert from these results"
              disabled={result.concerts.length === 0}
              onClick={openRandom}
              className="w-9 shrink-0 px-0 md:w-auto md:px-4"
            >
              <Dices />
              <span className="hidden md:inline">
                I&apos;m feeling fortuitous
              </span>
            </Button>
            {favourites && (
              <Button
                variant={showFavourites ? "default" : "outline"}
                aria-pressed={showFavourites}
                title="Show only your favourites"
                onClick={toggleFavourites}
                className="shrink-0 px-3"
              >
                <Heart className={cn(showFavourites && "fill-current")} />
                <span className="sr-only lg:not-sr-only">Favourites</span>
                <span className="tabular-nums">{countOnSite(favourites)}</span>
              </Button>
            )}
          </div>
          <Button
            variant="outline"
            className="lg:hidden"
            onClick={() => setFiltersOpen(true)}
          >
            <SlidersHorizontal />
            Filters
          </Button>
          <select
            aria-label="Sort"
            value={view.sort}
            onChange={(event) => {
              const sort = SORTS.find(({ id }) => id === event.target.value);
              if (sort) change((view) => ({ ...view, sort: sort.id }));
            }}
            className="ml-auto h-9 rounded-md border bg-background px-2 text-sm"
          >
            {SORTS.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {view.shared && (
          <SharedNote
            shared={view.shared}
            onSite={countOnSite(view.shared.ids)}
            onAdd={addShared}
            onShowAll={() => change((view) => ({ ...view, shared: null }))}
          />
        )}
        {showSuggestions && (
          <Suggestions
            suggestions={suggestions}
            hrefFor={hrefFor}
            onOpen={(id) => openConcert(id, 1)}
          />
        )}
        <div className="flex min-h-7 flex-wrap items-center gap-2 text-sm">
          <span aria-live="polite">
            {/* Without favourites, the text below says what to do. */}
            {result.concerts.length > 0 ||
            (showFavourites && listed.length === 0)
              ? formatConcerts(result.concerts.length)
              : "No concerts match"}
          </span>
          <SelectedFilters view={view} onChange={change} />
          {hasFilters(view) && (
            <button
              type="button"
              onClick={() => change(({ sort }) => ({ ...EMPTY_VIEW, sort }))}
              className="underline"
            >
              Clear all
            </button>
          )}
        </div>
        {showFavourites && <FavouritesNote />}
        <ConcertGrid
          // A new result starts at the first cards again. An open concert does not change it.
          key={viewUrl({ ...view, concert: null })}
          concerts={result.concerts}
          hrefFor={hrefFor}
          onOpen={(id) => openConcert(id, 1)}
          showsFavourites={showFavourites}
        />
      </div>

      {filtersOpen && (
        <Modal
          title="Filters"
          onClose={() => setFiltersOpen(false)}
          className="lg:hidden"
        >
          <div className="p-4">{filters}</div>
          <Footer className="border-t p-4 text-xs" />
          <form
            method="dialog"
            className="sticky bottom-0 border-t bg-background p-4"
          >
            <Button className="w-full">
              Show {formatConcerts(result.concerts.length)}
            </Button>
          </form>
        </Modal>
      )}
      {opened && (
        <ConcertDialog
          key={opened.id}
          concert={opened}
          similar={similar}
          hrefFor={hrefFor}
          onOpen={openSimilar}
          onClose={closeConcert}
          onTag={showOnlyTag}
        />
      )}
    </div>
  );
}

function Search({
  search,
  onSearch,
}: {
  search: string;
  onSearch: (search: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);

  // The input keeps its own text, because the URL can arrive later than the next key. It follows the
  // URL after Back or "Clear all". While the visitor types, an older search must not replace the text.
  useEffect(() => {
    const inUrl = new URLSearchParams(window.location.search).get("q") ?? "";
    if (ref.current && inUrl === search) ref.current.value = search;
  }, [search]);

  return (
    <Input
      ref={ref}
      type="search"
      aria-label="Search artist or title"
      placeholder="Search artist or title"
      defaultValue={search}
      onChange={(event) => onSearch(event.target.value)}
      className="w-full sm:max-w-xs"
    />
  );
}

function SelectedFilters({
  view,
  onChange,
}: {
  view: View;
  onChange: (change: (view: View) => View) => void;
}) {
  const size = SIZES.find(({ id }) => id === view.size);
  return (
    <>
      {view.favourites && !view.shared && (
        <Chip
          label="Favourites"
          onRemove={() => onChange((now) => ({ ...now, favourites: false }))}
        />
      )}
      {view.tags.map((id) => (
        <Chip
          key={id}
          label={findTag(id)?.label ?? id}
          onRemove={() =>
            onChange((now) => ({
              ...now,
              tags: now.tags.includes(id) ? toggleTag(now.tags, id) : now.tags,
            }))
          }
        />
      ))}
      {view.from !== null && (
        <Chip
          label={`From ${view.from}`}
          onRemove={() => onChange((now) => ({ ...now, from: null }))}
        />
      )}
      {view.to !== null && (
        <Chip
          label={`To ${view.to}`}
          onRemove={() => onChange((now) => ({ ...now, to: null }))}
        />
      )}
      {size && (
        <Chip
          label={size.label}
          onRemove={() => onChange((now) => ({ ...now, size: null }))}
        />
      )}
    </>
  );
}

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Remove ${label}`}
      onClick={onRemove}
      className="flex items-center gap-1 rounded-full bg-primary px-3 py-0.5 text-primary-foreground hover:bg-primary/90"
    >
      {label}
      <X className="size-3" />
    </button>
  );
}
