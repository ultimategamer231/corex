"use client";

import { Button } from "@corex/ui/components/button";
import { useEffect, useMemo, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { PagePreview } from "@/components/page-preview";
import { prepare } from "@/lib/draw/drawing";
import { pagesToPdf } from "@/lib/draw/pdf";
import { useDrawing } from "@/lib/draw/use-drawing";
import { problems, problemText } from "@/lib/errors";
import { LIMITS } from "@/lib/pdf/limits";
import { deletePage, movePage } from "@/lib/pdf/order";
import { openPhoto, type Photo } from "@/lib/pdf/photo";
import { firstLook, type PhotoLook, photoPages } from "@/lib/pdf/photos";
import { useList } from "@/lib/pdf/use-list";
import type { MakeResult } from "@/lib/pdf/use-result";
import type { Progress } from "@/lib/pdf/work";
import { useToday } from "@/lib/use-today";
import { Arrange } from "./arrange";
import { Sheet } from "./page-card";
import { Busy, pageCount, PHOTOS_ONLY, PickFirst, Trouble } from "./parts";
import { PdfShell, UntilCleared, usePdfJob } from "./pdf-shell";

const picture = (photo: Photo) => (
  <Sheet
    page={{ w: photo.picture.width, h: photo.picture.height, turn: 0 }}
    picture={photo.small}
  />
);

type BadPhoto = { name: string; text: string };

function PhotosToPdf({ onNew }: { onNew: () => void }) {
  const { items: photos, change, undo } = useList<Photo>();
  const [look, setLook] = useState<PhotoLook>(firstLook);
  const [bad, setBad] = useState<BadPhoto[]>([]);
  const [opening, setOpening] = useState<Progress | null>(null);
  const today = useToday();
  const count = useRef(0);
  /** The round of opening that counts; "Cancel" and leaving the page end it. */
  const round = useRef(0);
  useEffect(
    () => () => {
      round.current += 1;
    },
    [],
  );
  /** How far each photo should be turned, while it is on its way there. */
  const wanted = useRef(new Map<string, number>());

  async function add(files: File[]) {
    const mine = (round.current += 1);
    const room = LIMITS.photos - photos.length;
    const [taken, left] = [files.slice(0, room), files.slice(room)];
    const wrong: BadPhoto[] = left.length
      ? [{ name: `${left.length} more`, text: problems["too-many-photos"] }]
      : [];
    const good: Photo[] = [];
    setBad([]);
    for (const [i, file] of taken.entries()) {
      setOpening({ done: i, total: taken.length });
      try {
        good.push(await openPhoto(file, `photo-${(count.current += 1)}`));
      } catch (error) {
        wrong.push({ name: file.name, text: problemText(error) });
      }
      // A short rest, so that the page can show how far it is and hear "Cancel".
      await new Promise((done) => setTimeout(done));
      if (round.current !== mine) return;
    }
    setOpening(null);
    setBad(wrong);
    if (good.length === 0) return;
    change(`${good.length} ${good.length === 1 ? "photo" : "photos"} added`, (before) => [
      ...before,
      ...good,
    ]);
  }

  const numberOf = (id: string) => (before: Photo[]) =>
    `Photo ${before.findIndex((photo) => photo.id === id) + 1}`;
  /**
   * Turned from the first file again, so that a photo does not get worse with each turn. On a
   * slow phone this takes a moment: more taps meanwhile are added up.
   */
  async function turn(id: string) {
    const photo = photos.find((one) => one.id === id);
    if (!photo) return;
    const list = wanted.current;
    const running = list.has(id);
    list.set(id, ((list.get(id) ?? photo.turn) + 90) % 360);
    if (running) return;
    try {
      for (let at = photo.turn; at !== list.get(id);) {
        at = list.get(id) ?? at;
        const next = await openPhoto(photo.file, id, at);
        if (at !== list.get(id)) continue;
        change(
          (before) => `${numberOf(id)(before)} is turned`,
          // Moved or taken out meanwhile: it is turned where it is now, or not at all.
          (before) =>
            before.some((one) => one.id === id)
              ? before.map((one) => (one.id === id ? next : one))
              : before,
        );
      }
    } catch (error) {
      setBad([{ name: photo.caption, text: problemText(error) }]);
    } finally {
      list.delete(id);
    }
  }

  const from = useMemo(() => ({ photos, look }), [photos, look]);
  const name = `photos-${today}`;
  const make: MakeResult = async ({ line, progress, signal }) => {
    const { pages } = await prepare(
      photoPages(
        photos.map((photo) => photo.picture),
        look,
        line,
      ),
    );
    progress({ done: 0, total: pages.length });
    const made = await pagesToPdf(pages, { title: "Photos", made: new Date() });
    signal.throwIfAborted();
    return {
      blob: new Blob([made], { type: "application/pdf" }),
      name: `${name}.pdf`,
      detail: `PDF, ${pageCount(pages.length)}`,
    };
  };
  const job = usePdfJob(photos.length > 0 ? make : null, from);
  const { line } = job;
  const draw = useMemo(
    () =>
      photoPages(
        photos.map((photo) => photo.picture),
        look,
        line,
      ),
    [photos, look, line],
  );
  const { drawing } = useDrawing(draw);
  const pages = drawing?.pages ?? [];
  const [first] = pages;

  const messages = bad.map((one, i) => (
    <Trouble key={`${one.name}${i}`} kind="damaged" title={`${one.name}: not added`}>
      <p>{one.text}</p>
    </Trouble>
  ));

  return (
    <PdfShell
      id="photos"
      job={job}
      words="pages are ready"
      busyText="Your phone puts the photos on their pages."
      calm="Your photos do not change."
      small={first ? <PagePreview page={first} label="Your file" /> : undefined}
      preview={() => (
        <>
          <ul
            aria-label="The pages of the new file"
            className={
              pages.length === 1
                ? "mx-auto max-w-[460px]"
                : "grid grid-cols-2 items-center gap-4 sm:grid-cols-3"
            }
          >
            {pages.map((page, i) => (
              <li key={i}>
                <PagePreview
                  page={page}
                  label={`Page ${i + 1} of ${pages.length}`}
                  className="shadow-[0_12px_28px_-14px_rgb(5_47_45/0.55)] ring-1 ring-border"
                />
              </li>
            ))}
          </ul>
          <p className="mt-3 text-center text-[15px] text-ink-soft">
            This is exactly what you download.
          </p>
        </>
      )}
      onNew={onNew}
    >
      {opening ? (
        <div className="mx-auto max-w-[640px]">
          <Busy
            progress={opening}
            words="photos are ready"
            text="We turn each photo the right way up, make it smaller and remove the place where it was taken."
            calm="Your photos do not change."
            onCancel={() => {
              round.current += 1;
              setOpening(null);
            }}
          />
        </div>
      ) : photos.length === 0 ? (
        <>
          {messages.length > 0 ? (
            <div className="grid gap-3 px-4 pt-4 sm:px-8 sm:pt-8">{messages}</div>
          ) : null}
          <PickFirst
            title="Choose your photos"
            text={`Photos of papers, a diploma or an ID card. Up to ${LIMITS.photos} photos.`}
            button="Choose photos"
            accept={PHOTOS_ONLY}
            several
            onFiles={(files) => void add(files)}
          />
        </>
      ) : (
        <Arrange
          items={photos}
          word="photo"
          title={photos.length === 1 ? "Your photo" : "Your photos"}
          about={`${photos.length} ${photos.length === 1 ? "photo" : "photos"} on ${pageCount(pages.length)}`}
          picture={picture}
          onMove={(id, to) =>
            change(
              (before) => `${numberOf(id)(before)} is now photo ${to + 1}`,
              (before) => movePage(before, id, to),
            )
          }
          onTurn={(id) => void turn(id)}
          onDelete={(id) =>
            change(
              (before) => `${numberOf(id)(before)} is taken out`,
              (before) => deletePage(before, id),
            )
          }
          undo={undo}
          add={{
            name: "Add photos",
            accept: PHOTOS_ONLY,
            several: true,
            onFiles: (files) => void add(files),
          }}
          main={{ name: "Make the PDF", onClick: job.begin }}
        >
          {{
            above:
              messages.length > 0 ? (
                <>
                  {messages}
                  <Button variant="secondary" onClick={() => setBad([])}>
                    Go on without
                  </Button>
                </>
              ) : null,
            below: (
              <div className="mt-6 grid gap-5 lg:grid-cols-3 lg:gap-8">
                <Choice
                  label="Page size"
                  options={[
                    { value: "a4", name: "A4" },
                    { value: "letter", name: "US Letter" },
                    { value: "photo", name: "As the photo" },
                  ]}
                  value={look.paper}
                  onChange={(paper) => setLook({ ...look, paper })}
                  className="grid-cols-3"
                />
                {look.paper === "photo" ? null : (
                  <div>
                    <Choice
                      label="Photos on a page"
                      options={[
                        { value: "1", name: "1" },
                        { value: "2", name: "2" },
                        { value: "4", name: "4" },
                      ]}
                      value={look.each}
                      onChange={(each) => setLook({ ...look, each })}
                      className="grid-cols-3"
                    />
                    <p className="mt-1.5 text-sm text-muted">
                      2 is good for the front and back of an ID card.
                    </p>
                  </div>
                )}
                <Choice
                  label="White edge"
                  options={[
                    { value: "none", name: "None" },
                    { value: "small", name: "Small" },
                    { value: "wide", name: "Wide" },
                  ]}
                  value={look.margin}
                  onChange={(margin) => setLook({ ...look, margin })}
                  className="grid-cols-3"
                />
              </div>
            ),
          }}
        </Arrange>
      )}
    </PdfShell>
  );
}

export function PhotosTool() {
  return <UntilCleared>{(key, onNew) => <PhotosToPdf key={key} onNew={onNew} />}</UntilCleared>;
}
