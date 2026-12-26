"use client";

import { type Problem, ToolError } from "../errors";
import type { WantedPage } from "./build";
import type { FileFacts } from "./read";

/** One new PDF: its pages, its name and the title written in it. */
export type Part = { name: string; title: string; pages: WantedPage[] };

export type Job =
  | { kind: "look"; file: Blob }
  | {
      kind: "make";
      files: Blob[];
      /** Several parts come back together as one ZIP file. */
      parts: Part[];
      line: Uint8Array | null;
      made: Date;
    };

export type JobResults = {
  look: FileFacts;
  make: { blob: Blob; lost: number };
};

export type Answer =
  | { ready: true }
  | { done: number; total: number }
  | { result: JobResults[Job["kind"]] }
  | { problem: Problem };

export type Progress = { done: number; total: number };

/** Does a job in the background. A signal stops it at once and frees its memory. */
export function work<Kind extends Job["kind"]>(
  job: Extract<Job, { kind: Kind }>,
  { signal, progress }: { signal?: AbortSignal; progress?: (progress: Progress) => void } = {},
): Promise<JobResults[Kind]> {
  return new Promise((resolve, reject) => {
    let started = false;
    let worker: Worker;
    try {
      signal?.throwIfAborted();
      worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    } catch (error) {
      reject(signal?.aborted ? stopped() : wrongStart(error));
      return;
    }
    const stop = () => {
      worker.terminate();
      signal?.removeEventListener("abort", cancel);
    };
    const cancel = () => {
      stop();
      reject(stopped());
    };
    signal?.addEventListener("abort", cancel);
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ("ready" in data) {
        started = true;
        worker.postMessage(job);
      } else if ("done" in data) progress?.(data);
      else {
        stop();
        if ("problem" in data) reject(new ToolError(data.problem));
        else resolve(data.result as JobResults[Kind]);
      }
    };
    worker.onerror = (event) => {
      event.preventDefault();
      stop();
      // Before the first word it could not be loaded; later it ran out of memory.
      reject(new ToolError(started ? "no-memory" : "pdf-not-started"));
    };
  });
}

const wrongStart = (error: unknown) =>
  error instanceof ToolError ? error : new ToolError("pdf-not-started");

/** The person tapped "Cancel": no fault, and nothing to say. */
const stopped = () => new DOMException("Cancelled", "AbortError");
export const wasStopped = (error: unknown): boolean =>
  error instanceof DOMException && error.name === "AbortError";
