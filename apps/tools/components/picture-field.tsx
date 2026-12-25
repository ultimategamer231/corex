"use client";

import { Button } from "@corex/ui/components/button";
import { ImagePlus, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { openPicture, type SavedPicture } from "@/lib/draw/open-picture";
import { problemText } from "@/lib/errors";

/** A logo or a photo from the phone. It is opened here and sent nowhere. */
export function PictureField({
  label,
  add,
  value,
  onChange,
  longest,
  detail,
  photo,
}: {
  label: string;
  /** The words of the button, such as "Add your logo". */
  add: string;
  value: SavedPicture | null;
  onChange: (picture: SavedPicture | null) => void;
  /** The longer side in points, after opening. */
  longest: number;
  detail?: string;
  /** A photo and not a logo: it gets no see-through parts and stays small. */
  photo?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function open(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setProblem(null);
    try {
      onChange(await openPicture(file, longest, { photo }));
    } catch (error) {
      setProblem(problemText(error));
    }
    setBusy(false);
  }

  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className="mb-2 text-[15px] font-semibold">
        {label}
      </p>
      <input
        ref={input}
        type="file"
        accept="image/*,.svg"
        className="hidden"
        aria-label={add}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          void open(file);
        }}
      />
      {value ? (
        <div className="flex items-center gap-3 rounded-xl border border-border p-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- made on this device */}
          <img src={value.data} alt="" className="size-11 shrink-0 object-contain" />
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="flex min-h-11 min-w-0 flex-1 cursor-pointer flex-col justify-center text-left"
          >
            <span className="w-full truncate font-semibold">{value.name}</span>
            <span className="text-sm text-muted">{detail ?? "Tap to choose another one"}</span>
          </button>
          <Button variant="ghost" size="icon" aria-label="Remove it" onClick={() => onChange(null)}>
            <X aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <Button
          variant="secondary"
          className="min-h-12 w-full"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <ImagePlus aria-hidden="true" />
          {busy ? "Opening…" : add}
        </Button>
      )}
      {problem ? (
        <p role="alert" className="mt-1.5 text-sm font-medium text-danger">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
