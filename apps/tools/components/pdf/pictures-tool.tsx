"use client";

import { Button } from "@corex/ui/components/button";
import { Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { ToolError, problemText } from "@/lib/errors";
import { endName, fileSize, saveFile } from "@/lib/files";
import { LIMITS } from "@/lib/pdf/limits";
import { linePage } from "@/lib/pdf/line";
import { stem } from "@/lib/pdf/use-open";
import type { MakeResult } from "@/lib/pdf/use-result";
import { zipParts } from "@/lib/zip";
import { Advice, mostPages, pageCount, PDF_ONLY, PickButton, PickFirst, Trouble } from "./parts";
import { PdfShell, UntilCleared, usePdfJob } from "./pdf-shell";

type Kind = "jpg" | "png";
type Size = "small" | "large";
/** Points across a page: good on a screen, or good on paper too. */
const across: Record<Size, number> = { small: 1200, large: 2200 };

type Opened = { file: File; count: number };
type Made = { name: string; blob: Blob; address: string };

/** Lets the browser forget pictures that are no longer shown. */
function release(addresses: string[]) {
  for (const address of addresses.splice(0)) URL.revokeObjectURL(address);
}

function PdfToPictures({ onNew }: { onNew: () => void }) {
  const [open, setOpen] = useState<Opened | null>(null);
  const [bad, setBad] = useState<{ file: File; error: unknown } | null>(null);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<Kind>("jpg");
  const [size, setSize] = useState<Size>("small");
  const [pictures, setPictures] = useState<Made[]>([]);
  const newest = useRef(0);
  const addresses = useRef<string[]>([]);
  useEffect(
    () => () => {
      newest.current += 1;
      release(addresses.current);
    },
    [],
  );

  async function choose([file]: File[]) {
    if (!file) return;
    const mine = (newest.current += 1);
    setBusy(true);
    setBad(null);
    let next: Opened | null = null;
    let wrong: { file: File; error: unknown } | null = null;
    try {
      if (file.size > LIMITS.bytes) throw new ToolError("pdf-too-big");
      const { openPages } = await import("@/lib/pdf/pictures");
      const { count, close } = await openPages(file);
      close();
      if (count > LIMITS.pages) throw new ToolError("pdf-too-many-pages");
      next = { file, count };
    } catch (error) {
      wrong = { file, error };
    }
    if (mine !== newest.current) return;
    setBusy(false);
    setOpen(next);
    setBad(wrong);
    // Pictures of the file before no longer count.
    setFrom({});
    release(addresses.current);
    setPictures([]);
  }

  const title = stem(open?.file);
  const make: MakeResult = async ({ line, signal, progress }) => {
    if (!open) throw new ToolError("not-saved-file");
    const { openPages } = await import("@/lib/pdf/pictures");
    // The pictures of the last round go first, or a phone would hold both.
    release(addresses.current);
    setPictures([]);
    const mark = line ? await linePage() : null;
    const source = await openPages(open.file);
    const made: Made[] = [];
    try {
      for (let page = 0; page < open.count; page++) {
        signal.throwIfAborted();
        progress({ done: page, total: open.count });
        const { blob } = await source.picture(page, across[size], {
          type: kind === "jpg" ? "image/jpeg" : "image/png",
          line: mark,
          signal,
        });
        const number = `${page + 1}`.padStart(`${open.count}`.length, "0");
        const address = URL.createObjectURL(blob);
        addresses.current.push(address);
        made.push({ name: `${endName(title, `page ${number}`)}.${kind}`, blob, address });
      }
      progress({ done: open.count, total: open.count });
    } catch (error) {
      for (const { address } of made) URL.revokeObjectURL(address);
      throw error;
    } finally {
      source.close();
    }
    const [first] = made;
    const files = await Promise.all(
      made.length > 1
        ? made.map(async ({ name, blob }) => ({
            name,
            bytes: new Uint8Array(await blob.arrayBuffer()),
          }))
        : [],
    );
    signal.throwIfAborted();
    setPictures(made);
    if (first && made.length === 1)
      return { blob: first.blob, name: first.name, detail: "One picture" };
    return {
      blob: new Blob(zipParts(files, new Date()), { type: "application/zip" }),
      name: `${endName(title, "pictures")}.zip`,
      detail: `ZIP with ${made.length} pictures`,
    };
  };
  const [from, setFrom] = useState({});
  const job = usePdfJob(open ? make : null, from);
  const locked = bad?.error instanceof ToolError && bad.error.code === "pdf-locked";
  const [one] = pictures;

  return (
    <PdfShell
      id="pictures"
      job={job}
      words={open?.count === 1 ? "picture is ready" : "pictures are ready"}
      busyText="Your phone draws each page as a picture."
      calm="Your original file does not change."
      small={
        one ? (
          // eslint-disable-next-line @next/next/no-img-element -- made on this device
          <img src={one.address} alt="" className="block h-auto w-full" />
        ) : undefined
      }
      preview={() => (
        <>
          <ul
            aria-label="The pictures"
            className={
              pictures.length === 1
                ? "mx-auto max-w-[460px]"
                : "grid grid-cols-2 items-start gap-4 sm:grid-cols-3"
            }
          >
            {pictures.map(({ name, blob, address }, i) => (
              <li key={address}>
                {/* eslint-disable-next-line @next/next/no-img-element -- made on this device */}
                <img
                  src={address}
                  alt={`Page ${i + 1}`}
                  loading="lazy"
                  className="block h-auto w-full bg-white shadow-[0_12px_28px_-14px_rgb(5_47_45/0.55)] ring-1 ring-border"
                />
                {pictures.length > 1 ? (
                  <Button
                    variant="ghost"
                    className="mt-1 w-full text-primary"
                    aria-label={`Save page ${i + 1}, ${fileSize(blob.size)}`}
                    onClick={() => saveFile(blob, name)}
                  >
                    <Download aria-hidden="true" />
                    Page {i + 1}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-center text-[15px] text-ink-soft">
            {pictures.length > 1
              ? "Save one page here, or all of them together in one ZIP file."
              : "This is exactly what you download."}
          </p>
        </>
      )}
      onNew={onNew}
    >
      {!open ? (
        bad && !busy ? (
          <div className="mx-auto grid max-w-[640px] gap-4 p-4 sm:p-8">
            <Trouble kind={locked ? "locked" : "damaged"}>
              {locked ? (
                <>
                  <p>{bad.file.name} is locked by its maker. We cannot open it here.</p>
                  <Advice
                    list={[
                      "Ask the sender for a copy without a password",
                      "Or choose another file",
                    ]}
                  />
                </>
              ) : (
                <>
                  <p>
                    <b>{bad.file.name}</b>
                  </p>
                  <p>{problemText(bad.error)}</p>
                </>
              )}
            </Trouble>
            <PickButton
              accept={PDF_ONLY}
              onFiles={(files) => void choose(files)}
              variant="accent"
              size="lg"
            >
              Choose another file
            </PickButton>
          </div>
        ) : (
          <PickFirst
            title="Choose your PDF"
            text={`Every page becomes a picture, for WhatsApp or Facebook. ${mostPages}`}
            button="Choose a PDF"
            accept={PDF_ONLY}
            busy={busy}
            onFiles={(files) => void choose(files)}
          />
        )
      ) : (
        <div className="mx-auto grid max-w-[640px] gap-6 p-4 sm:p-8">
          <div>
            <p className="text-[17px] font-semibold break-words">{open.file.name}</p>
            <p className="text-[15px] text-muted">
              {pageCount(open.count)}, {fileSize(open.file.size)}
            </p>
          </div>
          <Choice
            label="What are the pictures for?"
            options={[
              { value: "small", name: "To send and read" },
              { value: "large", name: "To print" },
            ]}
            value={size}
            onChange={(next) => {
              setSize(next);
              setFrom({});
            }}
          />
          <div>
            <Choice
              label="Kind of picture"
              options={[
                { value: "jpg", name: "JPG" },
                { value: "png", name: "PNG" },
              ]}
              value={kind}
              onChange={(next) => {
                setKind(next);
                setFrom({});
              }}
            />
            <p className="mt-1.5 text-sm text-muted">
              JPG files are small. PNG keeps thin lines sharp, and is larger.
            </p>
          </div>
          <div className="grid gap-2.5">
            <Button variant="accent" size="lg" onClick={job.begin}>
              {open.count === 1 ? "Make the picture" : `Make ${open.count} pictures`}
            </Button>
            <PickButton
              accept={PDF_ONLY}
              onFiles={(files) => void choose(files)}
              variant="secondary"
              size="lg"
              disabled={busy}
            >
              {busy ? "Opening…" : "Choose another file"}
            </PickButton>
          </div>
        </div>
      )}
    </PdfShell>
  );
}

export function PicturesTool() {
  return <UntilCleared>{(key, onNew) => <PdfToPictures key={key} onNew={onNew} />}</UntilCleared>;
}
