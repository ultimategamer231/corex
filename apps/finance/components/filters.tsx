"use client";

import { cn } from "@corex/ui/lib/utils";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type * as React from "react";
import { useEffect, useRef, useTransition } from "react";
import { words } from "@/words";
import { useDesk } from "./books/desk";
import { Spinner } from "./spinner";

/** So long after the last key a typed day counts; a choice from a list counts at once. */
const TYPING = 500;

/**
 * The choices above a list. A change counts without a button to press; the old rows stay
 * until the new ones are there. Without JavaScript the button is there.
 */
export function Filters({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const desk = useDesk();
  const pathname = usePathname();
  const params = useSearchParams();
  const [working, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // "Back" shows the earlier list: the choices above it follow.
  useEffect(() => {
    for (const field of form.current?.elements ?? []) {
      if (field === document.activeElement) continue;
      if (field instanceof HTMLSelectElement) {
        // A value the list does not know, such as from a mistyped address, changes nothing.
        const value = params.get(field.name) ?? "";
        if ([...field.options].some((o) => o.value === value)) field.value = value;
      } else if (field instanceof HTMLInputElement) field.value = field.defaultValue;
    }
  }, [params]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function show() {
    clearTimeout(timer.current);
    if (!form.current?.checkValidity()) return;
    const query = new URLSearchParams();
    for (const [key, value] of new FormData(form.current))
      if (typeof value === "string" && value) query.set(key, value);
    const path = query.size ? `${pathname}?${query.toString()}` : pathname;
    // Without internet the page is here already.
    if (desk?.inside) desk.open(path);
    else start(() => router.push(path, { scroll: false }));
  }
  return (
    <form
      ref={form}
      method="get"
      aria-label={label}
      className={cn(
        "mb-4 grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap max-sm:[&>div]:w-full",
        className,
      )}
      onChange={(e) => {
        clearTimeout(timer.current);
        timer.current = setTimeout(show, e.target instanceof HTMLSelectElement ? 0 : TYPING);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        show();
      }}
    >
      {children}
      <noscript>
        <button
          type="submit"
          className="min-h-11 rounded-lg bg-primary px-4 font-semibold text-white"
        >
          {words.books.show}
        </button>
      </noscript>
      <span role="status" className="grid h-11 place-items-center text-primary max-sm:empty:hidden">
        {working ? (
          <>
            <Spinner />
            <span className="sr-only">{words.buttons.working}</span>
          </>
        ) : null}
      </span>
    </form>
  );
}
