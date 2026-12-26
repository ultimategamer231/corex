"use client";

import { Button } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { FilePlus2, FileX2, LockKeyhole, PenLine, X } from "lucide-react";
import { type DragEvent, type ReactNode, useRef, useState } from "react";
import { useDeviceWord } from "@/lib/device";
import { LIMITS } from "@/lib/pdf/limits";
import type { Progress } from "@/lib/pdf/work";

export const PDF_ONLY = "application/pdf,.pdf";
export const PHOTOS_ONLY = "image/*,.heic,.heif";
export const pageCount = (count: number) => `${count} ${count === 1 ? "page" : "pages"}`;
export const mostPages = `Up to ${LIMITS.bytes / 1024 / 1024} MB and ${LIMITS.pages} pages.`;

/** Opens the phone's own list of files. */
export function PickButton({
  accept,
  several,
  onFiles,
  children,
  ...props
}: {
  accept: string;
  several?: boolean;
  onFiles: (files: File[]) => void;
} & Omit<React.ComponentProps<typeof Button>, "onClick">) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={several}
        className="hidden"
        aria-label={typeof children === "string" ? children : "Choose a file"}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          // The same file can be chosen again.
          event.target.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
      <Button {...props} onClick={() => input.current?.click()}>
        {children}
      </Button>
    </>
  );
}

/** A file can also be dropped onto the whole panel. */
export function useDrop(onFiles: (files: File[]) => void) {
  const [over, setOver] = useState(false);
  const holds = (event: DragEvent) => event.dataTransfer.types.includes("Files");
  return {
    over,
    zone: {
      onDragOver: (event: DragEvent) => {
        if (!holds(event)) return;
        event.preventDefault();
        setOver(true);
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (event: DragEvent) => {
        if (!holds(event)) return;
        event.preventDefault();
        setOver(false);
        const files = [...event.dataTransfer.files];
        if (files.length > 0) onFiles(files);
      },
    },
  };
}

/** The first step of each job: nothing but the file. */
export function PickFirst({
  title,
  text,
  button,
  busy,
  ...pick
}: {
  title: string;
  text: string;
  button: string;
  /** While the file is opened. */
  busy?: boolean;
  accept: string;
  several?: boolean;
  onFiles: (files: File[]) => void;
}) {
  const device = useDeviceWord();
  const { over, zone } = useDrop(pick.onFiles);
  return (
    <div {...zone} className="p-4 sm:p-8">
      <div
        className={cn(
          "grid justify-items-center gap-1 rounded-2xl border-[1.5px] border-dashed px-4 py-9 text-center transition-colors duration-150 sm:py-14",
          over ? "border-primary bg-tint" : "border-border-strong",
        )}
      >
        <FilePlus2 className="size-9 text-primary" strokeWidth={1.6} aria-hidden="true" />
        <p className="mt-3 text-xl font-extrabold tracking-[-0.02em]">{title}</p>
        <p className="max-w-[34em] text-ink-soft">{text}</p>
        <PickButton {...pick} variant="accent" size="lg" className="mt-5" disabled={busy}>
          {busy ? "Opening…" : button}
        </PickButton>
        {device === "computer" ? (
          <p className="mt-2 text-sm text-muted">You can also drop it here.</p>
        ) : null}
      </div>
    </div>
  );
}

const troubles = {
  locked: { icon: LockKeyhole, title: "This file is locked" },
  damaged: { icon: FileX2, title: "This file did not open" },
  signed: { icon: PenLine, title: "This file is signed" },
} as const;

/** What is wrong with a file and what the person can do, in one box (TOOL-17). */
export function Trouble({
  kind,
  title,
  children,
}: {
  kind: keyof typeof troubles;
  title?: string;
  children: ReactNode;
}) {
  const { icon: Icon, title: usual } = troubles[kind];
  return (
    <div role="alert" className="rounded-xl bg-warning-subtle p-4 leading-relaxed">
      <p className="flex items-center gap-2 text-[17px] font-semibold text-warning">
        <Icon className="size-5 shrink-0" aria-hidden="true" />
        {title ?? usual}
      </p>
      <div className="mt-2 grid gap-2 break-words">{children}</div>
    </div>
  );
}

export const Locked = ({ file }: { file: string }) => (
  <p>
    {file} has a password, so nobody can change it without that password. We cannot open it here.
  </p>
);

export const Signed = ({ file, line }: { file: string; line: boolean }) => (
  <p>
    {file} has a digital signature. Any change breaks it{line ? ", also the small Corex line" : ""}.
    The new file will no longer count as signed.
  </p>
);

export function Advice({ list }: { list: string[] }) {
  return (
    <div>
      <p className="font-semibold">What you can do</p>
      <ul className="mt-1 list-disc pl-5">
        {list.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

/** A big job at work: how far it is, and the way out. */
export function Busy({
  progress,
  words,
  text,
  calm,
  onCancel,
}: {
  progress: Progress | null;
  /** "photos are ready" */
  words: string;
  text: string;
  /** The last line: "Your photos do not change." */
  calm: string;
  onCancel: () => void;
}) {
  const { done, total } = progress ?? { done: 0, total: 0 };
  return (
    <div className="p-5 sm:p-10">
      <p className="leading-tight" aria-hidden="true">
        <span className="block font-display text-[clamp(44px,12vw,60px)] leading-none font-extrabold tracking-[-0.04em] tabular-nums">
          {total ? `${done} of ${total}` : "Opening…"}
        </span>
        {total ? <span className="mt-2 block text-[17px]">{words}</span> : null}
      </p>
      <div
        role="progressbar"
        aria-label={words}
        aria-valuemin={0}
        aria-valuemax={total || undefined}
        aria-valuenow={total ? done : undefined}
        aria-valuetext={total ? `${done} of ${total} ${words}` : "Opening"}
        className="mt-6 h-3 overflow-hidden rounded-full bg-surface-muted"
      >
        <div
          className="h-full origin-left rounded-full bg-primary transition-transform duration-200 ease-linear"
          style={{ transform: `scaleX(${total ? done / total : 0})` }}
        />
      </div>
      <p className="mt-5 leading-relaxed text-ink-soft">{text} Keep this page open.</p>
      <Button variant="secondary" size="lg" className="mt-6 w-full" onClick={onCancel}>
        <X aria-hidden="true" />
        Cancel
      </Button>
      <p className="mt-3 text-center text-[15px] text-muted">{calm}</p>
    </div>
  );
}
