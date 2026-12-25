"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  clearCount,
  currentKeeping,
  type Keeping,
  readDraft,
  startStore,
  subscribeStore,
  writeDraft,
} from "./store";

/** Whether work is saved here; the bar at the top shows it. */
export function useKeeping(): Keeping {
  useEffect(() => {
    void startStore();
  }, []);
  return useSyncExternalStore(subscribeStore, currentKeeping, () => "starting");
}

/**
 * Unfinished work that is saved while the person types. `check` turns whatever was saved,
 * also by an older version, into something the form can use. Until `ready` the form waits,
 * so that nobody types over saved work that is still being read.
 */
export function useDraft<T>(
  key: string,
  check: (saved: unknown) => T,
): { value: T; set: (change: (before: T) => T) => void; ready: boolean } {
  const [value, setValue] = useState<T>(() => check(undefined));
  const [ready, setReady] = useState(false);
  const cleared = useSyncExternalStore(subscribeStore, clearCount, () => 0);
  const latest = useRef(value);
  const checkRef = useRef(check);
  // Saved at once, one after the other: while one change is being written, only the
  // newest of the next ones waits. Closing the page right after typing loses nothing.
  const writing = useRef(false);
  const waiting = useRef(false);
  useEffect(() => {
    checkRef.current = check;
  });

  const save = useCallback(async () => {
    waiting.current = true;
    if (writing.current) return;
    writing.current = true;
    while (waiting.current) {
      waiting.current = false;
      // A refusal changes the bar at the top; the work itself stays in the page.
      await writeDraft(key, latest.current).catch(() => undefined);
    }
    writing.current = false;
  }, [key]);

  useEffect(() => {
    let gone = false;
    // After "Clear everything" nothing typed before may be saved again.
    waiting.current = false;
    void readDraft(key).then((saved) => {
      if (gone) return;
      latest.current = checkRef.current(saved);
      setValue(latest.current);
      setReady(true);
    });
    return () => {
      gone = true;
    };
  }, [key, cleared]);

  const set = useCallback(
    (change: (before: T) => T) => {
      latest.current = change(latest.current);
      setValue(latest.current);
      void save();
    },
    [save],
  );

  return { value, set, ready };
}
