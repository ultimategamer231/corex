"use client";

import { Button } from "@corex/ui/components/button";
import { ArrowDown, ArrowUp, CircleCheck, FileX2, LockKeyhole, Plus, X } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { endName, fileSize } from "@/lib/files";
import { makePdfs } from "@/lib/pdf/make";
import { movePage, pagesOf } from "@/lib/pdf/order";
import { type BadPdf, type OpenPdf, stem, useOpen } from "@/lib/pdf/use-open";
import type { MakeResult } from "@/lib/pdf/use-result";
import { useThumbs } from "@/lib/pdf/use-thumbs";
import {
  Advice,
  Locked,
  mostPages,
  pageCount,
  PDF_ONLY,
  PickButton,
  PickFirst,
  Signed,
  Trouble,
} from "./parts";
import { PdfShell, UntilCleared, usePdfJob } from "./pdf-shell";
import { ResultPages } from "./result-pages";

type Row = { id: string } & (({ kind: "good" } & OpenPdf) | ({ kind: "bad" } & BadPdf));

/** What each kind of trouble is called in the list and in the box above it. */
const wordsFor = (bad: BadPdf) =>
  bad.code === "pdf-locked"
    ? { row: "Locked with a password", one: "One file is locked", many: "files are locked" }
    : bad.code === "pdf-too-big" || bad.code === "pdf-too-many-pages"
      ? { row: "Too much for one job", one: "One file is too much", many: "files are too much" }
      : { row: "Did not open", one: "One file did not open", many: "files did not open" };

function FileRow({
  row,
  first,
  last,
  onMove,
  onRemove,
}: {
  row: Row;
  first: boolean;
  last: boolean;
  onMove: (by: number) => void;
  onRemove: () => void;
}) {
  const { name, size } = row.file;
  let icon: ReactNode = <CircleCheck className="text-primary" aria-hidden="true" />;
  if (row.kind === "bad")
    icon =
      row.code === "pdf-locked" ? (
        <LockKeyhole className="text-warning" aria-hidden="true" />
      ) : (
        <FileX2 className="text-warning" aria-hidden="true" />
      );
  return (
    <li className="flex items-center gap-1 border-t border-border py-2.5 [&>svg]:size-5 [&>svg]:shrink-0">
      {icon}
      <span className="ml-2.5 min-w-0 flex-1">
        <span className="block leading-snug font-semibold break-words">{name}</span>
        {row.kind === "good" ? (
          <span className="block text-[15px] text-muted">
            {pageCount(row.facts.pages.length)}, {fileSize(size)}
            {row.facts.signed ? ", signed" : ""}
          </span>
        ) : (
          <span className="block text-[15px] font-semibold text-warning">{wordsFor(row).row}</span>
        )}
      </span>
      {row.kind === "good" ? (
        <>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Move ${name} up`}
            disabled={first}
            onClick={() => onMove(-1)}
          >
            <ArrowUp aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Move ${name} down`}
            disabled={last}
            onClick={() => onMove(1)}
          >
            <ArrowDown aria-hidden="true" />
          </Button>
        </>
      ) : null}
      <Button variant="ghost" size="icon" aria-label={`Remove ${name}`} onClick={onRemove}>
        <X aria-hidden="true" />
      </Button>
    </li>
  );
}

function JoinFiles({ onNew }: { onNew: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const count = useRef(0);
  const { busy, open: look } = useOpen();
  const get = useThumbs();
  const good = rows.filter((row) => row.kind === "good");
  const bad = rows.filter((row) => row.kind === "bad");
  const signed = good.filter((row) => row.facts.signed);

  const choose = (files: File[]) =>
    void look(files, good, (found) => {
      // Not shown here, but it brings the part that draws pages. The finished file is then
      // also seen when the internet is gone (TOOL-03).
      const [first] = found.good;
      if (first) get(first.file, 0).catch(() => undefined);
      const id = () => `${(count.current += 1)}`;
      // In the order in which they were chosen, the ones that did not work too.
      const more = files.flatMap((file): Row[] => {
        const fine = found.good.find((one) => one.file === file);
        const wrong = found.bad.find((one) => one.file === file);
        if (fine) return [{ id: id(), kind: "good", ...fine }];
        return wrong ? [{ id: id(), kind: "bad", ...wrong }] : [];
      });
      setRows((before) => [...before, ...more]);
    });

  const pages = good.reduce((sum, { facts }) => sum + facts.pages.length, 0);
  const title = stem(good[0]?.file);
  const make: MakeResult = async (options) =>
    makePdfs({
      ...options,
      files: good.map(({ file }) => file),
      parts: [
        {
          name: `${endName(title, `and ${good.length - 1} more`)}.pdf`,
          title,
          pages: good.flatMap(({ facts }, i) => pagesOf(i, facts.pages.length)),
        },
      ],
    });
  const job = usePdfJob(good.length > 1 ? make : null, rows);
  const [wrong] = bad;
  const kinds = wrong ? wordsFor(wrong) : null;
  const locked = bad.filter(({ code }) => code === "pdf-locked");

  return (
    <PdfShell
      id="join"
      job={job}
      words="pages are ready"
      busyText="Your phone puts the files together."
      calm="Your original files do not change."
      preview={({ blob }) => <ResultPages blob={blob} count={pages} />}
      onNew={onNew}
    >
      {rows.length === 0 ? (
        <PickFirst
          title="Choose two or more PDFs"
          text={`They become one file, in the order you like. ${mostPages}`}
          button="Choose PDFs"
          accept={PDF_ONLY}
          several
          busy={busy}
          onFiles={choose}
        />
      ) : (
        <div className="mx-auto max-w-[720px] p-4 sm:p-8">
          {wrong && kinds ? (
            <div className="mb-4">
              <Trouble
                kind={wrong.code === "pdf-locked" ? "locked" : "damaged"}
                title={bad.length === 1 ? kinds.one : `${bad.length} files cannot be joined`}
              >
                {locked.map(({ id, file }) => (
                  <Locked key={id} file={file.name} />
                ))}
                {bad.map(({ id, code, file, text }) =>
                  code === "pdf-locked" ? null : (
                    <p key={id}>
                      <b>{file.name}</b>: {text}
                    </p>
                  ),
                )}
                {locked.length > 0 ? (
                  <Advice
                    list={[
                      "Ask the sender for a copy without a password",
                      "Or leave this file out and join the others",
                    ]}
                  />
                ) : null}
              </Trouble>
            </div>
          ) : null}
          {signed.map(({ id, file }) => (
            <div key={id} className="mb-4">
              <Trouble kind="signed" title="One file is signed">
                <Signed file={file.name} line={job.line} />
                <p>Your original file does not change. Keep it.</p>
              </Trouble>
            </div>
          ))}
          <ul aria-label="The files in their order" className="border-b border-border">
            {rows.map((row) => {
              const at = good.findIndex(({ id }) => id === row.id);
              return (
                <FileRow
                  key={row.id}
                  row={row}
                  first={at === 0}
                  last={at === good.length - 1}
                  onMove={(by) => {
                    // Files that do not work are no place to stop at.
                    const next = good[at + by];
                    if (next)
                      setRows(
                        movePage(
                          rows,
                          row.id,
                          rows.findIndex(({ id }) => id === next.id),
                        ),
                      );
                  }}
                  onRemove={() => setRows(rows.filter(({ id }) => id !== row.id))}
                />
              );
            })}
          </ul>
          <p role="status" className="mt-3 text-[15px] text-muted">
            {good.length > 0
              ? `${good.length} ${good.length === 1 ? "file" : "files"}, ${pageCount(pages)} together`
              : ""}
          </p>
          <div className="mt-4 grid gap-2.5">
            <PickButton
              accept={PDF_ONLY}
              several
              onFiles={choose}
              variant="outline"
              size="lg"
              disabled={busy}
            >
              <Plus aria-hidden="true" />
              {busy ? "Opening…" : "Choose another file"}
            </PickButton>
            <Button
              variant="accent"
              size="lg"
              disabled={good.length < 2 || busy}
              onClick={job.begin}
            >
              {good.length < 2
                ? "Choose one more file to join"
                : bad.length === 1
                  ? `Leave it out and join ${good.length} files`
                  : bad.length > 1
                    ? `Leave them out and join ${good.length} files`
                    : signed.length > 0
                      ? "Make a changed copy anyway"
                      : `Join ${good.length} files`}
            </Button>
          </div>
        </div>
      )}
    </PdfShell>
  );
}

export function JoinTool() {
  return <UntilCleared>{(key, onNew) => <JoinFiles key={key} onNew={onNew} />}</UntilCleared>;
}
