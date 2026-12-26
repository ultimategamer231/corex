/// <reference lib="webworker" />
// Runs in the background, so the page never freezes (TOOL-16). One job, then it is thrown
// away together with everything it had in memory; "Cancel" does the same at once.
import { ToolError } from "../errors";
import { zipParts } from "../zip";
import { buildPdf } from "./build";
import { LIMITS } from "./limits";
import { factsOf, readPdfFile, type Source } from "./read";
import type { Answer, Job, JobResults } from "./work";

declare const self: DedicatedWorkerGlobalScope;

const tell = (answer: Answer, give: Transferable[] = []) => self.postMessage(answer, give);

const open = async (file: Blob) => readPdfFile(new Uint8Array(await file.arrayBuffer()));

/** A short rest, so that the news about the progress can leave. */
const rest = () => new Promise((done) => setTimeout(done));

async function run(job: Job): Promise<JobResults[Job["kind"]]> {
  if (job.kind === "look") {
    if (job.file.size > LIMITS.bytes) throw new ToolError("pdf-too-big");
    const facts = factsOf(await open(job.file));
    if (facts.pages.length > LIMITS.pages) throw new ToolError("pdf-too-many-pages");
    return facts;
  }
  const sources: Source[] = [];
  for (const file of job.files) sources.push(await open(file));
  const total = job.parts.reduce((sum, part) => sum + part.pages.length, 0);
  let done = 0;
  tell({ done, total });
  const files: { name: string; bytes: Uint8Array<ArrayBuffer> }[] = [];
  let lost = 0;
  for (const part of job.parts) {
    const built = await buildPdf(sources, part.pages, {
      line: job.line,
      title: part.title,
      made: job.made,
      progress: async () => {
        tell({ done: ++done, total });
        if (done % 5 === 0) await rest();
      },
    });
    lost += built.lost;
    files.push({ name: part.name, bytes: built.bytes });
  }
  const [only] = files;
  if (only && files.length === 1)
    return { blob: new Blob([only.bytes], { type: "application/pdf" }), lost };
  return { blob: new Blob(zipParts(files, job.made), { type: "application/zip" }), lost };
}

self.onmessage = (event: MessageEvent<Job>) => {
  run(event.data).then(
    (result) => tell({ result }),
    (error: unknown) =>
      tell({
        problem:
          error instanceof ToolError
            ? error.code
            : error instanceof RangeError
              ? "no-memory"
              : "not-saved-file",
      }),
  );
};
tell({ ready: true });
