"use client";

import { useCallback, useEffect, useState } from "react";
import type { Page } from "@/lib/draw/page";
import { checkPage, type CodeProblem } from "@/lib/qr/check";
import type { CodeLook } from "@/lib/qr/code";

/** "no-reader": the program that scans could not be loaded, so nobody knows yet. */
export type Checked = "waiting" | "good" | "no-reader" | CodeProblem[];

/** Scans a finished page a moment after the last change (TOOL-11). */
export function useCheck(
  page: Page | null | undefined,
  look: CodeLook | null,
): { checked: Checked; scanAgain: () => void } {
  const [round, setRound] = useState(0);
  const [result, setResult] = useState<{ page: Page; checked: Checked }>();
  useEffect(() => {
    if (!page || !look) return;
    let old = false;
    const timer = setTimeout(() => {
      checkPage(page, look).then(
        (problems) => {
          if (!old) setResult({ page, checked: problems.length ? problems : "good" });
        },
        // Nothing is handed out that was not scanned.
        () => {
          if (!old) setResult({ page, checked: "no-reader" });
        },
      );
    }, 250);
    return () => {
      old = true;
      clearTimeout(timer);
    };
  }, [page, look, round]);
  const scanAgain = useCallback(() => {
    setResult(undefined);
    setRound((n) => n + 1);
  }, []);
  return { checked: result && result.page === page ? result.checked : "waiting", scanAgain };
}
