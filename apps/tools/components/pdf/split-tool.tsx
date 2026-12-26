"use client";

import { Button } from "@corex/ui/components/button";
import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import { cn } from "@corex/ui/lib/utils";
import { Check } from "lucide-react";
import { memo, useCallback, useState } from "react";
import { Choice } from "@/components/choice";
import { endName } from "@/lib/files";
import { makePdfs } from "@/lib/pdf/make";
import { readRanges, writeRanges } from "@/lib/pdf/ranges";
import type { PageFacts } from "@/lib/pdf/read";
import { type BadPdf, type OpenPdf, stem, useOpen } from "@/lib/pdf/use-open";
import type { MakeResult } from "@/lib/pdf/use-result";
import { type GetThumb, useThumbs } from "@/lib/pdf/use-thumbs";
import { BadFirst } from "./bad-file";
import { Sheet, useThumb } from "./page-card";
import { mostPages, pageCount, PDF_ONLY, PickButton, PickFirst, Signed, Trouble } from "./parts";
import { PdfShell, UntilCleared, usePdfJob } from "./pdf-shell";
import { ResultPages } from "./result-pages";

const PageToPick = memo(function PageToPick({
  file,
  page,
  size,
  chosen,
  get,
  onPick,
}: {
  file: File;
  page: number;
  size: PageFacts;
  chosen: boolean;
  get: GetThumb;
  onPick: (page: number) => void;
}) {
  const { place, picture } = useThumb(get, file, page - 1);
  return (
    <li
      ref={place as React.Ref<HTMLLIElement>}
      className="[contain-intrinsic-size:auto_240px] [content-visibility:auto]"
    >
      <button
        type="button"
        aria-pressed={chosen}
        aria-label={`Page ${page}`}
        onClick={() => onPick(page)}
        className={cn(
          "relative block w-full cursor-pointer overflow-hidden rounded-xl border-[1.5px] bg-background transition-[border-color,box-shadow,transform] duration-150 active:scale-[0.98]",
          chosen ? "border-primary shadow-[0_0_0_3px_var(--color-tint)]" : "border-border",
        )}
      >
        <Sheet page={{ ...size, turn: 0 }} picture={picture} />
        <span className="flex min-h-9 items-center justify-center border-t border-border-subtle text-sm font-bold tabular-nums">
          {page}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-2 right-2 flex size-7 items-center justify-center rounded-full border-[1.5px]",
            chosen ? "border-primary bg-primary text-white" : "border-border-strong bg-white",
          )}
        >
          {chosen ? <Check className="size-4" strokeWidth={3} /> : null}
        </span>
      </button>
    </li>
  );
});

type Work = { pages: number[]; how: "one" | "each" };

function SplitFile({ onNew }: { onNew: () => void }) {
  const [open, setOpen] = useState<OpenPdf | null>(null);
  const [bad, setBad] = useState<BadPdf | null>(null);
  const [asked, setAsked] = useState<OpenPdf | null>(null);
  const [work, setWork] = useState<Work>({ pages: [], how: "one" });
  const { pages, how } = work;
  /** What stands in the box while somebody types; otherwise it follows the taps. */
  const [typed, setTyped] = useState<string | null>(null);
  const { busy, open: look } = useOpen();
  const get = useThumbs();
  const count = open?.facts.pages.length ?? 0;

  const take = (next: OpenPdf | null) => {
    setOpen(next);
    setAsked(null);
    setTyped(null);
    setWork({ pages: [], how: "one" });
  };
  const choose = (files: File[]) =>
    void look(files.slice(0, 1), [], ({ good: [good], bad: [wrong] }) => {
      setBad(wrong ?? null);
      if (good?.facts.signed) setAsked(good);
      else take(good ?? null);
    });
  const pick = useCallback((page: number) => {
    setTyped(null);
    setWork((before) => ({
      ...before,
      pages: before.pages.includes(page)
        ? before.pages.filter((one) => one !== page)
        : [...before.pages, page].sort((a, b) => a - b),
    }));
  }, []);

  const wrong = typed !== null && readRanges(typed, count) === null;
  const title = stem(open?.file);
  const digits = `${count}`.length;
  const pageName = (page: number) => endName(title, `page ${`${page}`.padStart(digits, "0")}`);
  const each = how === "each" && pages.length > 1;
  const make: MakeResult = async (options) =>
    makePdfs({
      ...options,
      files: open ? [open.file] : [],
      zipName: endName(title, "pages"),
      parts: each
        ? pages.map((page) => ({
            name: `${pageName(page)}.pdf`,
            title: `${title}, page ${page}`,
            pages: [{ file: 0, page: page - 1, turn: 0 }],
          }))
        : [
            {
              name: `${endName(title, `pages ${writeRanges(pages)}`)}.pdf`,
              title,
              pages: pages.map((page) => ({ file: 0, page: page - 1, turn: 0 })),
            },
          ],
    });
  const job = usePdfJob(open && pages.length > 0 ? make : null, work);

  return (
    <PdfShell
      id="split"
      job={job}
      words="pages are ready"
      busyText="Your phone takes out the pages."
      calm="Your original file does not change."
      preview={({ blob }) =>
        each ? (
          <>
            <p className="font-semibold">In the ZIP file</p>
            <ul className="mt-2 border-b border-border">
              {pages.map((page) => (
                <li key={page} className="border-t border-border py-3 break-words">
                  {pageName(page)}.pdf
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[15px] text-ink-soft">
              A ZIP file is one packet with all files. Tap it in your Downloads to open it.
            </p>
          </>
        ) : (
          <ResultPages blob={blob} count={pages.length} />
        )
      }
      onNew={onNew}
    >
      {asked ? (
        <div className="mx-auto grid max-w-[640px] gap-4 p-4 sm:p-8">
          <Trouble kind="signed">
            <Signed file={asked.file.name} line={job.line} />
          </Trouble>
          <p className="text-ink-soft">Your original file does not change. Keep it.</p>
          <div className="grid gap-2.5">
            <PickButton accept={PDF_ONLY} onFiles={choose} variant="accent" size="lg">
              Choose another file
            </PickButton>
            <Button variant="secondary" size="lg" onClick={() => take(asked)}>
              Make a changed copy anyway
            </Button>
          </div>
        </div>
      ) : !open ? (
        bad && !busy ? (
          <BadFirst bad={bad} onFiles={choose} />
        ) : (
          <PickFirst
            title="Choose your PDF"
            text={`Then tap the pages you need. ${mostPages}`}
            button="Choose a PDF"
            accept={PDF_ONLY}
            busy={busy}
            onFiles={choose}
          />
        )
      ) : (
        <>
          <div className="p-4 sm:p-6 lg:px-8">
            <p className="text-[17px] font-semibold break-words lg:text-xl">{open.file.name}</p>
            <p className="text-[15px] text-muted">{pageCount(count)}</p>
            <p className="mt-3 text-ink-soft">Tap the pages you need, or type their numbers.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
              <Field
                name="pages"
                label="Pages"
                error={
                  wrong
                    ? `Type numbers from 1 to ${count}, for example 1-3, ${Math.min(5, count)}.`
                    : undefined
                }
              >
                <Input
                  value={typed ?? writeRanges(pages)}
                  placeholder={count > 1 ? "1-3, 5" : "1"}
                  autoComplete="off"
                  inputMode="text"
                  onChange={(event) => {
                    setTyped(event.target.value);
                    const next = readRanges(event.target.value, count);
                    if (next) setWork({ pages: next, how });
                  }}
                  onBlur={() => {
                    if (!wrong) setTyped(null);
                  }}
                />
              </Field>
              <div className="flex gap-2 sm:mt-7">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setTyped(null);
                    setWork({ pages: Array.from({ length: count }, (_, i) => i + 1), how });
                  }}
                >
                  Choose all
                </Button>
                <Button
                  variant="secondary"
                  disabled={pages.length === 0}
                  onClick={() => {
                    setTyped(null);
                    setWork({ pages: [], how });
                  }}
                >
                  Choose none
                </Button>
              </div>
            </div>
          </div>
          <div className="px-4 pb-5 sm:px-6 lg:border-t lg:border-border lg:bg-surface lg:p-8">
            <ul
              aria-label="The pages of the file"
              className="grid grid-cols-2 gap-3.5 sm:grid-cols-4 lg:grid-cols-6 lg:gap-5"
            >
              {open.facts.pages.map((size, i) => (
                <PageToPick
                  key={i}
                  file={open.file}
                  page={i + 1}
                  size={size}
                  chosen={pages.includes(i + 1)}
                  get={get}
                  onPick={pick}
                />
              ))}
            </ul>
          </div>
          <div className="sticky bottom-0 z-10 rounded-b-[20px] border-t border-border bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 lg:flex lg:items-end lg:justify-between lg:gap-8 lg:px-8">
            {pages.length > 1 ? (
              <Choice
                label={`${pages.length} pages are chosen. Make`}
                options={[
                  { value: "one", name: "One PDF" },
                  { value: "each", name: "One PDF for each page" },
                ]}
                value={how}
                onChange={(next) => setWork({ pages, how: next })}
                className="lg:grid-cols-[160px_220px]"
              />
            ) : null}
            <Button
              variant="accent"
              size="lg"
              className={cn("w-full lg:ml-auto lg:w-auto", pages.length > 1 && "mt-3 lg:mt-0")}
              disabled={pages.length === 0 || wrong}
              onClick={job.begin}
            >
              {pages.length === 0
                ? "Choose a page first"
                : `Take out ${pages.length === 1 ? "this page" : `these ${pages.length} pages`}`}
            </Button>
          </div>
        </>
      )}
    </PdfShell>
  );
}

export function SplitTool() {
  return <UntilCleared>{(key, onNew) => <SplitFile key={key} onNew={onNew} />}</UntilCleared>;
}
