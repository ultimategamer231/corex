"use client";

import { fileName } from "../files";
import { linePdf } from "./line";
import type { MakeResult, Result } from "./use-result";
import { type Part, work } from "./work";

/** What the page says when a filled form lost something. */
const lostNote = (lost: number) =>
  lost > 0
    ? `${lost === 1 ? "One filled box" : `${lost} filled boxes`} of a form could not be taken over. Compare the new file with your original before you send it.`
    : undefined;

/** Pages of opened files become one new PDF, or several in one ZIP file. */
export async function makePdfs({
  files,
  parts,
  zipName = "pdf-files",
  line,
  signal,
  progress,
}: Parameters<MakeResult>[0] & {
  files: File[];
  parts: Part[];
  zipName?: string;
}): Promise<Result> {
  const { blob, lost } = await work<"make">(
    {
      kind: "make",
      files,
      parts: parts.map((part) => ({
        ...part,
        pages: part.pages.map(({ file, page, turn }) => ({ file, page, turn })),
      })),
      line: line ? await linePdf() : null,
      made: new Date(),
    },
    { signal, progress },
  );
  const [first] = parts;
  const pages = parts.reduce((sum, part) => sum + part.pages.length, 0);
  return {
    blob,
    name: first && parts.length === 1 ? first.name : `${fileName(zipName)}.zip`,
    detail:
      parts.length === 1
        ? `PDF, ${pages} ${pages === 1 ? "page" : "pages"}`
        : `ZIP with ${parts.length} PDF files`,
    note: lostNote(lost),
  };
}
