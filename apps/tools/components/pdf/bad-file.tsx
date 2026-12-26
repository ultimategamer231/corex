"use client";

import { Button } from "@corex/ui/components/button";
import type { BadPdf } from "@/lib/pdf/use-open";
import { Advice, Locked, PDF_ONLY, PickButton, Trouble } from "./parts";

/** One file that does not work, with its own words (TOOL-17). */
export function BadFile({ bad, title }: { bad: BadPdf; title?: string }) {
  return bad.code === "pdf-locked" ? (
    <Trouble kind="locked" title={title}>
      <Locked file={bad.file.name} />
      <Advice list={["Ask the sender for a copy without a password", "Or choose another file"]} />
    </Trouble>
  ) : (
    <Trouble kind="damaged" title={title}>
      <p>
        <b>{bad.file.name}</b>
      </p>
      <p>{bad.text}</p>
    </Trouble>
  );
}

/** The first file did not work: nothing else to do here but choose another one. */
export function BadFirst({ bad, onFiles }: { bad: BadPdf; onFiles: (files: File[]) => void }) {
  return (
    <div className="mx-auto grid max-w-[640px] gap-4 p-4 sm:p-8">
      <BadFile bad={bad} />
      <PickButton accept={PDF_ONLY} onFiles={onFiles} variant="accent" size="lg">
        Choose another file
      </PickButton>
    </div>
  );
}

/** Files that were added later and did not work; the others stay as they are. */
export function BadLater({ list, onGone }: { list: BadPdf[]; onGone: (bad: BadPdf) => void }) {
  return list.map((bad, i) => (
    <div key={`${bad.file.name}${i}`} className="grid gap-2">
      <BadFile bad={bad} title={`${bad.file.name} was not added`} />
      <Button variant="secondary" onClick={() => onGone(bad)}>
        Go on without it
      </Button>
    </div>
  ));
}
