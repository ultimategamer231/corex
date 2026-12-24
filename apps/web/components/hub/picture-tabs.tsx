"use client";

import { cn } from "@corex/ui/lib/utils";
import Image from "next/image";
import { useState } from "react";
import type { HubPicture } from "@/lib/hub/types";

/** The workbook in its window: one sheet in view, with its tabs underneath as in Excel. */
export function PictureTabs({
  fileName,
  note,
  label,
  pictures,
  unoptimized = false,
}: {
  fileName: string;
  note: string;
  /** What the tabs are: "Sheets" or "Pages". */
  label: string;
  pictures: HubPicture[];
  /** A preview's pictures are private and must not be kept by the image service. */
  unoptimized?: boolean;
}) {
  const [open, setOpen] = useState(0);
  return (
    <div className="overflow-hidden rounded-2xl bg-background shadow-[0_0_0_1px_var(--color-border),0_40px_80px_-32px_rgb(5_47_45/0.55)]">
      <div className="flex min-h-[52px] items-center justify-between gap-3 bg-primary-darker px-5 text-[15px] font-semibold text-white">
        <span className="min-w-0 truncate">{fileName}</span>
        <span className="shrink-0 text-sm font-normal text-on-dark-muted">{note}</span>
      </div>
      {pictures.map((picture, i) => (
        <div
          key={picture.id}
          hidden={i !== open}
          role="region"
          aria-label={picture.name}
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be keyboard focusable
          tabIndex={0}
          className="overflow-x-auto"
        >
          <Image
            src={picture.src}
            alt={picture.alt}
            width={picture.width}
            height={picture.height}
            sizes="(min-width: 1280px) 1200px, (min-width: 640px) 94vw, 620px"
            priority={i === 0}
            unoptimized={unoptimized}
            className="h-auto w-full max-w-none min-w-[620px]"
          />
        </div>
      ))}
      {pictures.length > 1 ? (
        <div role="group" aria-label={label} className="flex overflow-x-auto bg-surface-muted">
          {pictures.map((picture, i) => (
            <button
              key={picture.id}
              type="button"
              aria-pressed={i === open}
              onClick={() => setOpen(i)}
              className={cn(
                "min-h-[52px] shrink-0 cursor-pointer px-[clamp(16px,2.4vw,30px)] font-semibold whitespace-nowrap transition-colors duration-150",
                i === open
                  ? "bg-background text-primary-dark shadow-[inset_0_4px_0_var(--color-accent)]"
                  : "text-ink-soft hover:text-primary-dark",
              )}
            >
              {picture.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
