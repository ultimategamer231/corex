"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type Problem, problemText, ToolError } from "../errors";
import { LIMITS } from "./limits";
import type { FileFacts } from "./read";
import { wasStopped, work } from "./work";

export type OpenPdf = { file: File; facts: FileFacts };
/** A file that cannot be used, and why. */
export type BadPdf = { file: File; code: Problem | null; text: string };

/** Looks into chosen PDF files, one after the other: a phone has room for one at a time. */
export function useOpen() {
  const [busy, setBusy] = useState(false);
  const running = useRef<AbortController>(undefined);
  useEffect(() => () => running.current?.abort(), []);

  const open = useCallback(
    async (
      chosen: File[],
      /** What is open already; the limits count for everything together. */
      before: OpenPdf[] = [],
      keep: (found: { good: OpenPdf[]; bad: BadPdf[] }) => void,
    ) => {
      running.current?.abort();
      const mine = (running.current = new AbortController());
      setBusy(true);
      let bytes = before.reduce((sum, { file }) => sum + file.size, 0);
      let pages = before.reduce((sum, { facts }) => sum + facts.pages.length, 0);
      const good: OpenPdf[] = [];
      const bad: BadPdf[] = [];
      for (const file of chosen) {
        try {
          if (bytes + file.size > LIMITS.bytes) throw new ToolError("pdf-too-big");
          const facts = await work<"look">({ kind: "look", file }, { signal: mine.signal });
          if (pages + facts.pages.length > LIMITS.pages) throw new ToolError("pdf-too-many-pages");
          bytes += file.size;
          pages += facts.pages.length;
          good.push({ file, facts });
        } catch (error) {
          if (wasStopped(error)) return;
          bad.push({
            file,
            code: error instanceof ToolError ? error.code : null,
            text: problemText(error),
          });
        }
      }
      setBusy(false);
      keep({ good, bad });
    },
    [],
  );
  return { busy, open };
}

/** The name of a file without its ending, for the name of the new one. */
export const stem = (file: File | undefined): string =>
  (file?.name ?? "").replace(/\.[^.]{1,5}$/, "");
