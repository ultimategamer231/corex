"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { problemText } from "../errors";
import { type Progress, wasStopped } from "./work";

/** A finished file with the words below its name. */
export type Result = { blob: Blob; name: string; detail: string; note?: string };

/** Makes the file, with the Corex line or without it. */
export type MakeResult = (options: {
  line: boolean;
  signal: AbortSignal;
  progress: (progress: Progress) => void;
}) => Promise<Result>;

export type Making =
  | { state: "none" }
  | { state: "busy"; progress: Progress | null }
  | { state: "done"; result: Result; line: boolean }
  | { state: "failed"; problem: string };

/** One big job at a time. A new one, "Cancel" and leaving the page stop the one before. */
export function useResult() {
  const [making, setMaking] = useState<Making>({ state: "none" });
  const running = useRef<AbortController>(undefined);
  useEffect(() => () => running.current?.abort(), []);

  const start = useCallback(async (make: MakeResult, line: boolean) => {
    running.current?.abort();
    const mine = (running.current = new AbortController());
    setMaking({ state: "busy", progress: null });
    const now = (next: Making) => {
      if (running.current === mine && !mine.signal.aborted) setMaking(next);
    };
    try {
      const result = await make({
        line,
        signal: mine.signal,
        progress: (progress) => now({ state: "busy", progress }),
      });
      now({ state: "done", result, line });
    } catch (error) {
      if (!wasStopped(error)) now({ state: "failed", problem: problemText(error) });
    }
  }, []);

  const cancel = useCallback(() => {
    running.current?.abort();
    setMaking({ state: "none" });
  }, []);
  return { making, start, cancel };
}
