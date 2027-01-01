"use client";

import { useSyncExternalStore } from "react";

import { parseFavourites } from "~/lib/favourites";

const KEY = "favourites";
const NONE: string[] = [];

const listeners = new Set<() => void>();
let lastText: string | null = null;
let lastIds = NONE;

/** The same list until it changes, as React needs. Null if the browser blocks storage. */
function read(): string[] | null {
  let text: string | null;
  try {
    text = window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
  if (text !== lastText) {
    lastText = text;
    lastIds = parseFavourites(text);
  }
  return lastIds;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Only for changes in other tabs.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** Reads the stored list again first, so that two tabs do not overwrite each other. */
export function changeFavourites(change: (ids: string[]) => string[]) {
  const ids = read();
  if (!ids) return;
  window.localStorage.setItem(KEY, JSON.stringify(change(ids)));
  listeners.forEach((listener) => listener());
}

/** Empty in the first HTML. Null if the browser blocks storage. */
export function useFavourites(): string[] | null {
  return useSyncExternalStore(subscribe, read, () => NONE);
}

/** Renders a card again only when its own heart changes. Null if the browser blocks storage. */
export function useIsFavourite(id: string): boolean | null {
  return useSyncExternalStore(
    subscribe,
    () => read()?.includes(id) ?? null,
    () => false,
  );
}
