"use client";

import { Button } from "@corex/ui/components/button";
import { useMemo, useState } from "react";
import { useThumbs } from "@/lib/pdf/use-thumbs";
import { useThumb } from "./page-card";

function ResultPage({
  file,
  number,
  count,
  get,
}: {
  file: File;
  number: number;
  count: number;
  get: ReturnType<typeof useThumbs>;
}) {
  const { place, picture } = useThumb(get, file, number - 1);
  return (
    <li ref={place as React.Ref<HTMLLIElement>}>
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element -- made on this device
        <img
          src={picture}
          alt={`Page ${number} of ${count}`}
          className="block h-auto w-full bg-white shadow-[0_12px_28px_-14px_rgb(5_47_45/0.55)] ring-1 ring-border"
        />
      ) : (
        <span className="block aspect-[210/297] bg-surface-muted ring-1 ring-border" />
      )}
      <span className="mt-1.5 block text-center text-sm text-muted tabular-nums">{number}</span>
    </li>
  );
}

const FIRST = 12;

/** The finished file, opened once more, so that everybody sees what is really in it (TOOL-05). */
export function ResultPages({ blob, count }: { blob: Blob; count: number }) {
  const get = useThumbs(600);
  const file = useMemo(() => new File([blob], "result.pdf", { type: blob.type }), [blob]);
  const [all, setAll] = useState(false);
  const shown = all ? count : Math.min(count, FIRST);
  return (
    <>
      <ul
        aria-label="The pages of the new file"
        className={count === 1 ? "mx-auto max-w-[460px]" : "grid grid-cols-2 gap-4 sm:grid-cols-3"}
      >
        {Array.from({ length: shown }, (_, i) => (
          <ResultPage key={i} file={file} number={i + 1} count={count} get={get} />
        ))}
      </ul>
      <p className="mt-3 text-center text-[15px] text-ink-soft">
        This is exactly what you download.
      </p>
      {shown < count ? (
        <Button variant="secondary" className="mt-3 w-full" onClick={() => setAll(true)}>
          Show all {count} pages
        </Button>
      ) : null}
    </>
  );
}
