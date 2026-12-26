"use client";

import { useCallback, useEffect, useRef } from "react";
import type { PageSource } from "./pictures";

/** Small pictures of the pages of opened files, made one after the other when asked for. */
export type GetThumb = (file: File, page: number) => Promise<string>;

/**
 * Loads pdf.js with the first file that is opened. A page that comes into sight last is
 * drawn first, so fast scrolling through 200 pages does not wait for all of them.
 */
export function useThumbs(wide = 300): GetThumb {
  const state = useRef<{
    sources: Map<File, Promise<PageSource>>;
    made: Map<string, Promise<string>>;
    ids: Map<File, number>;
    addresses: string[];
    waiting: (() => Promise<void>)[];
    busy: boolean;
    gone: boolean;
  }>(undefined);

  useEffect(() => {
    state.current = {
      sources: new Map(),
      made: new Map(),
      ids: new Map(),
      addresses: [],
      waiting: [],
      busy: false,
      gone: false,
    };
    return () => {
      const old = state.current;
      if (!old) return;
      old.gone = true;
      for (const source of old.sources.values())
        source.then(
          (pages) => pages.close(),
          () => undefined,
        );
      for (const address of old.addresses) URL.revokeObjectURL(address);
      state.current = undefined;
    };
  }, []);

  return useCallback(
    (file, page) => {
      const now = state.current;
      if (!now) return Promise.reject(new Error("closed"));
      const id = now.ids.get(file) ?? now.ids.size;
      now.ids.set(file, id);
      const key = `${id}-${page}`;
      const known = now.made.get(key);
      if (known) return known;
      const run = async () => {
        if (now.busy) return;
        now.busy = true;
        for (let job = now.waiting.pop(); job && !now.gone; job = now.waiting.pop()) await job();
        now.busy = false;
      };
      const making = new Promise<string>((resolve, reject) => {
        now.waiting.push(async () => {
          try {
            let source = now.sources.get(file);
            if (!source) {
              source = import("./pictures").then((m) => m.openPages(file));
              now.sources.set(file, source);
              // For example without internet for a moment: the next page tries it again.
              source.catch(() => now.sources.delete(file));
            }
            const { blob } = await (await source).picture(page, wide);
            if (now.gone) throw new Error("closed");
            const address = URL.createObjectURL(blob);
            now.addresses.push(address);
            resolve(address);
          } catch (error) {
            // The page without a picture can still be moved. The next look tries again.
            now.made.delete(key);
            reject(error instanceof Error ? error : new Error("no-picture"));
          }
        });
      });
      now.made.set(key, making);
      void run();
      return making;
    },
    [wide],
  );
}
