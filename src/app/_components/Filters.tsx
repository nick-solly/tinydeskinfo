"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { type ReactNode, useState } from "react";

import { type Result, SIZES, toggleTag, type View } from "~/lib/browse";
import { cn } from "~/lib/utils";
import { type Facet, type Tag, tagGroups } from "~/lib/vocabulary";

type FiltersProps = {
  view: View;
  result: Result;
  /** The number of concerts for each tag in the whole collection. */
  totals: Map<string, number>;
  years: number[];
  onChange: (change: (view: View) => View) => void;
};

export function Filters({
  view,
  result,
  totals,
  years,
  onChange,
}: FiltersProps) {
  const total = (id: string) => totals.get(id) ?? 0;
  const isKnown = ({ id }: Tag) => total(id) > 0;
  /** The tags of a facet with one level, the most common first. */
  const mostCommon = (facet: Exclude<Facet, "instrument">) =>
    tagGroups(facet)
      .map(({ broad }) => broad)
      .filter(isKnown)
      .sort((a, b) => total(b.id) - total(a.id));
  const vibes = mostCommon("vibe");
  const instruments = tagGroups("instrument").filter(({ broad }) =>
    isKnown(broad),
  );

  const tagItem = ({ id, label }: { id: string; label: string }) => (
    <Item
      key={id}
      label={label}
      count={result.tagCounts.get(id) ?? 0}
      selected={view.tags.includes(id)}
      onClick={() =>
        onChange((now) => ({ ...now, tags: toggleTag(now.tags, id) }))
      }
    />
  );

  return (
    <div className="grid gap-6 text-sm">
      <Section title="Genre">{mostCommon("genre").map(tagItem)}</Section>
      {vibes.length > 0 && <Section title="Vibe">{vibes.map(tagItem)}</Section>}
      <Section title="Instrument">
        {instruments.map(({ broad, ...group }) => {
          const specific = group.specific.filter(isKnown);
          return (
            <Group
              key={broad.id}
              label={broad.label}
              startsOpen={specific.some(({ id }) => view.tags.includes(id))}
              heading={tagItem(broad)}
            >
              {specific.length > 0 && specific.map(tagItem)}
            </Group>
          );
        })}
      </Section>
      <Section title="Year">
        <div className="flex items-center gap-2 px-2">
          <YearSelect
            label="From year"
            value={view.from}
            years={years.filter((year) => year <= (view.to ?? Infinity))}
            onChange={(from) => onChange((now) => ({ ...now, from }))}
          />
          to
          <YearSelect
            label="To year"
            value={view.to}
            years={years.filter((year) => year >= (view.from ?? 0))}
            onChange={(to) => onChange((now) => ({ ...now, to }))}
          />
        </div>
      </Section>
      <Section title="Group size">
        {SIZES.map(({ id, label }) => (
          <Item
            key={id}
            label={label}
            count={result.sizeCounts.get(id) ?? 0}
            selected={view.size === id}
            onClick={() =>
              onChange((now) => ({ ...now, size: now.size === id ? null : id }))
            }
          />
        ))}
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-1 px-2 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

type GroupProps = {
  label: string;
  startsOpen: boolean;
  heading: ReactNode;
  /** The specific instruments, or false if there are none. */
  children: ReactNode;
};

function Group({ label, startsOpen, heading, children }: GroupProps) {
  // Null until the visitor opens or closes the group.
  const [choice, setChoice] = useState<boolean | null>(null);
  const open = choice ?? startsOpen;
  const Icon = open ? ChevronDown : ChevronRight;

  return (
    <div>
      <div className="flex items-center">
        <div className="w-6 shrink-0">
          {children && (
            <button
              type="button"
              aria-expanded={open}
              aria-label={`More about ${label}`}
              onClick={() => setChoice(!open)}
              className="block rounded p-1 hover:bg-accent"
            >
              <Icon className="size-4" />
            </button>
          )}
        </div>
        <div className="min-w-0 flex-1">{heading}</div>
      </div>
      {open && <div className="pl-10">{children}</div>}
    </div>
  );
}

type ItemProps = {
  label: string;
  count: number;
  selected: boolean;
  onClick: () => void;
};

function Item({ label, count, selected, onClick }: ItemProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={count === 0 && !selected}
      onClick={onClick}
      className={cn(
        "flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left disabled:opacity-40",
        selected
          ? "bg-primary text-primary-foreground"
          : "enabled:hover:bg-accent",
      )}
    >
      <span className="truncate">{label}</span>
      <span className="tabular-nums opacity-70">{count}</span>
    </button>
  );
}

type YearSelectProps = {
  label: string;
  value: number | null;
  years: number[];
  onChange: (year: number | null) => void;
};

function YearSelect({ label, value, years, onChange }: YearSelectProps) {
  return (
    <select
      aria-label={label}
      value={value ?? ""}
      onChange={(event) => onChange(Number(event.target.value) || null)}
      className="h-9 rounded-md border bg-background px-2"
    >
      <option value="">Any</option>
      {years.map((year) => (
        <option key={year}>{year}</option>
      ))}
    </select>
  );
}
