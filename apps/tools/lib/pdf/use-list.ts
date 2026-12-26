"use client";

import { useCallback, useState } from "react";
import { type Past, remember } from "./order";

/**
 * A list with the way back. Every change starts from the list as it is at that moment, so
 * work that takes a while (opening a file, turning a photo) never brings back an old list.
 */
export function useList<Item>() {
  const [{ items, past }, setList] = useState<{ items: Item[]; past: Past<Item>[] }>({
    items: [],
    past: [],
  });
  const change = useCallback(
    (words: string | ((before: Item[]) => string), next: (before: Item[]) => Item[]) =>
      setList((now) => {
        const after = next(now.items);
        if (after === now.items) return now;
        // The first pages of a job are no step that can be taken back.
        if (now.items.length === 0 && now.past.length === 0) return { items: after, past: [] };
        const said = typeof words === "string" ? words : words(now.items);
        return { items: after, past: remember(now.past, { pages: now.items, words: said }) };
      }),
    [],
  );
  const back = useCallback(
    () =>
      setList((now) => {
        const last = now.past.at(-1);
        return last ? { items: last.pages, past: now.past.slice(0, -1) } : now;
      }),
    [],
  );
  const last = past.at(-1);
  return { items, past, change, undo: last ? { words: last.words, back } : null };
}
