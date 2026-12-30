"use client";

import { cn } from "@corex/ui/lib/utils";
import { Camera, FileText, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFormResult } from "@/components/action-form";
import { CARD } from "@/components/card";
import { Working } from "@/components/spinner";
import { smallPhoto } from "@/lib/photo";
import { RECEIPT_FIELDS } from "@/lib/receipts";
import { words } from "@/words";
import { useReset } from "./use-reset";

const W = words.money;
type Slot = { field: string; url?: string; working?: boolean };

/** Photos of the receipt, one field for each page. A photo is made small before it is sent. */
export function Photos({ maxMb, kept = 0 }: { maxMb: number; kept?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const [slots, setSlots] = useState<Slot[]>([]);
  const { fieldErrors } = useFormResult();
  const [first = ""] = RECEIPT_FIELDS;
  const free = RECEIPT_FIELDS.find((field) => !slots.some((s) => s.field === field));
  useReset(box, () => setSlots([]));
  // The pictures on the screen are given back when they are not needed any more.
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const made = urls.current;
    return () => made.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  async function choose(field: string, input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return setSlots((old) => old.filter((s) => s.field !== field));
    const put = (slot: Slot) =>
      setSlots((old) =>
        old.some((s) => s.field === field)
          ? old.map((s) => (s.field === field ? slot : s))
          : [...old, slot],
      );
    put({ field, working: true });
    const small = await smallPhoto(file);
    if (small !== file) {
      const files = new DataTransfer();
      files.items.add(small);
      input.files = files.files;
    }
    const url = small.type.startsWith("image/") ? URL.createObjectURL(small) : undefined;
    if (url) urls.current.add(url);
    put({ field, url });
  }
  function remove(field: string) {
    const input = inputs.current.get(field);
    if (input) input.value = "";
    setSlots((old) => old.filter((s) => s.field !== field));
  }

  const error = RECEIPT_FIELDS.map((f) => fieldErrors?.[f]).find(Boolean);
  return (
    <div ref={box} className="flex flex-col gap-3">
      {slots.length > 0 ? (
        <ul
          className={cn(
            "grid gap-3",
            slots.length > 1 && "grid-cols-2 sm:grid-cols-4 lg:grid-cols-2",
          )}
        >
          {slots.map((slot, i) => (
            <li
              key={slot.field}
              className={cn(CARD, "relative grid min-h-36 place-items-center overflow-hidden")}
            >
              {slot.working ? (
                <span className="flex items-center gap-2 text-muted">
                  <Working>{words.buttons.working}</Working>
                </span>
              ) : slot.url ? (
                // eslint-disable-next-line @next/next/no-img-element -- a picture on this device
                <img
                  src={slot.url}
                  alt={W.photoN(i + 1)}
                  className="max-h-48 w-full object-contain lg:max-h-80"
                />
              ) : (
                <FileText className="size-10 text-primary" aria-hidden="true" />
              )}
              <button
                type="button"
                onClick={() => remove(slot.field)}
                aria-label={W.removePhoto(i + 1)}
                className="absolute top-2 right-2 grid size-11 place-items-center rounded-lg border border-border-strong bg-background text-ink transition-colors hover:border-primary hover:text-primary"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {RECEIPT_FIELDS.map((field, i) => (
        // Every field stays in the form with its photo; only the next free one is offered.
        <label
          key={field}
          hidden={field !== free}
          className={cn(
            "flex min-h-14 cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed border-border-strong bg-background px-4 font-semibold text-primary transition-colors hover:border-primary hover:bg-tint",
            "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
            slots.length === 0 && "lg:min-h-40 lg:flex-col",
          )}
        >
          <Camera className="size-[22px]" aria-hidden="true" />
          {slots.length === 0 ? W.takePhoto : W.nextPage}
          <input
            ref={(el) => {
              if (el) inputs.current.set(field, el);
            }}
            type="file"
            name={field}
            aria-label={i === 0 ? W.photos : W.photoN(i + 1)}
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="absolute size-11 opacity-0"
            aria-invalid={error ? true : undefined}
            aria-describedby={`${first}-hint`}
            onChange={(e) => void choose(field, e.currentTarget)}
          />
        </label>
      ))}
      <p id={`${first}-hint`} className={cn("text-sm", error ? "text-danger" : "text-muted")}>
        {error ??
          [kept > 0 ? W.keptPhotos(kept) : "", W.photoLimit(maxMb)].filter(Boolean).join(" ")}
      </p>
    </div>
  );
}
