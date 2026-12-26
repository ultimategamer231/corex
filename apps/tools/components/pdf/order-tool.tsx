"use client";

import { Button } from "@corex/ui/components/button";
import { useCallback, useMemo, useRef, useState } from "react";
import { endName } from "@/lib/files";
import {
  deletePage,
  movePage,
  type OrderPage,
  pagesOf,
  type Past,
  turnPage,
} from "@/lib/pdf/order";
import { useList } from "@/lib/pdf/use-list";
import { type BadPdf, type OpenPdf, stem, useOpen } from "@/lib/pdf/use-open";
import type { MakeResult } from "@/lib/pdf/use-result";
import { type GetThumb, useThumbs } from "@/lib/pdf/use-thumbs";
import { makePdfs } from "@/lib/pdf/make";
import { Arrange } from "./arrange";
import { BadFirst, BadLater } from "./bad-file";
import { Sheet, useThumb } from "./page-card";
import { mostPages, pageCount, PDF_ONLY, PickButton, PickFirst, Signed, Trouble } from "./parts";
import { PdfShell, UntilCleared, usePdfJob } from "./pdf-shell";
import { ResultPages } from "./result-pages";

type PageItem = OrderPage & { caption: string };

function Thumb({ item, open, get }: { item: PageItem; open: OpenPdf[]; get: GetThumb }) {
  const from = open[item.file];
  const { place, picture } = useThumb(get, from?.file, item.page);
  const size = from?.facts.pages[item.page] ?? { w: 210, h: 297 };
  return (
    <span ref={place} className="block">
      <Sheet page={{ ...size, turn: item.turn }} picture={picture} />
    </span>
  );
}

/** Files at the end of the list that no page and no step back needs any more are closed. */
function stillUsed(open: OpenPdf[], pages: PageItem[], past: Past<PageItem>[]): OpenPdf[] {
  const last = [pages, ...past.map((step) => step.pages)]
    .flat()
    .reduce((most, page) => Math.max(most, page.file), -1);
  return last + 1 < open.length ? open.slice(0, last + 1) : open;
}

function OrderPages({ onNew }: { onNew: () => void }) {
  const [files, setFiles] = useState<OpenPdf[]>([]);
  const { items: pages, past, change, undo } = useList<PageItem>();
  const [bad, setBad] = useState<BadPdf[]>([]);
  /** Files with a signature that wait for an answer. */
  const [asked, setAsked] = useState<OpenPdf[]>([]);
  const { busy, open: look } = useOpen();
  const get = useThumbs();
  const open = useMemo(() => stillUsed(files, pages, past), [files, pages, past]);
  /** Counts the rounds of adding, so that a page never gets a name that was used before. */
  const added = useRef(0);

  const take = (more: OpenPdf[]) => {
    const first = open.length;
    const round = (added.current += 1);
    const come = more.flatMap(({ file, facts }, i) =>
      pagesOf(first + i, facts.pages.length).map((page) => ({
        ...page,
        id: `${round}-${page.id}`,
        caption: first + more.length > 1 ? file.name : `was page ${page.page + 1}`,
      })),
    );
    setFiles([...open, ...more]);
    change(`${pageCount(come.length)} added`, (before) => [...before, ...come]);
  };
  const choose = (chosen: File[]) =>
    void look(chosen, open, ({ good, bad: wrong }) => {
      setBad(wrong);
      setAsked(good.filter(({ facts }) => facts.signed));
      const free = good.filter(({ facts }) => !facts.signed);
      if (free.length > 0) take(free);
    });

  const numberOf = (id: string) => (before: PageItem[]) =>
    `Page ${before.findIndex((page) => page.id === id) + 1}`;

  const name = stem(open[0]?.file);
  const make: MakeResult = async (options) =>
    makePdfs({
      ...options,
      files: open.map(({ file }) => file),
      parts: [{ name: `${endName(name, "new")}.pdf`, title: name, pages }],
    });
  const job = usePdfJob(open.length > 0 && pages.length > 0 ? make : null, pages);
  const picture = useCallback(
    (item: PageItem) => <Thumb item={item} open={open} get={get} />,
    [open, get],
  );
  const [first] = asked;
  const [wrong] = bad;
  const original = open.reduce((sum, { facts }) => sum + facts.pages.length, 0);

  return (
    <PdfShell
      id="order"
      job={job}
      words="pages are ready"
      busyText="Your phone puts the pages together."
      calm="Your original file does not change."
      preview={({ blob }) => <ResultPages blob={blob} count={pages.length} />}
      onNew={onNew}
    >
      {first ? (
        <div className="mx-auto grid max-w-[640px] gap-4 p-4 sm:p-8">
          <Trouble kind="signed">
            <Signed file={first.file.name} line={job.line} />
          </Trouble>
          <p className="text-ink-soft">Your original file does not change. Keep it.</p>
          <div className="grid gap-2.5">
            <PickButton accept={PDF_ONLY} several onFiles={choose} variant="accent" size="lg">
              Choose another file
            </PickButton>
            <Button
              variant="secondary"
              size="lg"
              onClick={() => {
                take([first]);
                setAsked(asked.slice(1));
              }}
            >
              Make a changed copy anyway
            </Button>
            {open.length > 0 ? (
              <Button variant="ghost" size="lg" onClick={() => setAsked(asked.slice(1))}>
                Go on without it
              </Button>
            ) : null}
          </div>
        </div>
      ) : open.length === 0 ? (
        wrong && !busy ? (
          <BadFirst bad={wrong} onFiles={choose} />
        ) : (
          <PickFirst
            title="Choose your PDF"
            text={`Then move, turn or delete its pages. ${mostPages}`}
            button="Choose a PDF"
            accept={PDF_ONLY}
            several
            busy={busy}
            onFiles={choose}
          />
        )
      ) : (
        <Arrange
          items={pages}
          word="page"
          title={open.map(({ file }) => file.name).join(", ")}
          about={`${pageCount(pages.length)} now, ${original} in the original${open.length > 1 ? "s" : ""}`}
          picture={picture}
          onMove={(id, to) =>
            change(
              (before) => `${numberOf(id)(before)} is now page ${to + 1}`,
              (before) => movePage(before, id, to),
            )
          }
          onTurn={(id) =>
            change(
              (before) => `${numberOf(id)(before)} is turned`,
              (before) => turnPage(before, id),
            )
          }
          onDelete={(id) =>
            change(
              (before) => `${numberOf(id)(before)} is deleted`,
              (before) => deletePage(before, id),
            )
          }
          undo={undo}
          add={{
            name: "Add pages",
            busy,
            accept: PDF_ONLY,
            several: true,
            onFiles: choose,
          }}
          main={{ name: "Make the PDF", onClick: job.begin }}
        >
          {{
            above:
              bad.length > 0 ? (
                <BadLater list={bad} onGone={(gone) => setBad(bad.filter((one) => one !== gone))} />
              ) : null,
          }}
        </Arrange>
      )}
    </PdfShell>
  );
}

export function OrderTool() {
  return <UntilCleared>{(key, onNew) => <OrderPages key={key} onNew={onNew} />}</UntilCleared>;
}
