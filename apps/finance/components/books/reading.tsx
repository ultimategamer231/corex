"use client";

import { cn } from "@corex/ui/lib/utils";
import type * as React from "react";
import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/card";
import { Working } from "@/components/spinner";
import { type Books, readBooks } from "@/lib/books/shelf";
import { words } from "@/words";
import type { Desk } from "./desk";

const D = words.device.desk;

/**
 * Something read from the books on this device. What was there stays, a little faded, until the
 * next figures are ready; new work and news from the server are counted at once.
 */
export function Reading<T>({
  desk,
  asked,
  read,
  children,
}: {
  desk: Desk;
  /** Everything the figures depend on, for example the address. */
  asked: string;
  read: (books: Books) => Promise<T>;
  children: (found: T, books: Books) => React.ReactNode;
}) {
  const { me, lists, raw, waiting } = desk;
  const [state, setState] = useState<
    { asked: string; found: T; books: Books } | number | "none" | "failed"
  >();
  const latest = useRef(read);
  useEffect(() => {
    latest.current = read;
  });
  useEffect(() => {
    if (!lists || !raw) return;
    let here = true;
    readBooks(me.id, { raw, lists, waiting }, (books) => latest.current(books)).then(
      (result) => {
        if (here)
          setState(
            typeof result === "object" && result ? { asked, ...result } : (result ?? "none"),
          );
      },
      () => {
        if (here) setState("failed");
      },
    );
    return () => {
      here = false;
    };
  }, [asked, lists, me.id, raw, waiting]);
  if (state === undefined)
    return (
      <Card className="p-6 text-muted">
        <p role="status" className="flex items-center gap-2.5">
          <Working>{D.preparing}</Working>
        </p>
      </Card>
    );
  if (typeof state !== "object")
    return (
      <Card className="p-6">
        <p>
          {typeof state === "number" ? D.filling(state) : state === "none" ? D.noBooks : D.failed}
        </p>
      </Card>
    );
  const old = state.asked !== asked;
  return (
    <div
      aria-busy={old}
      className={cn("transition-opacity duration-150", old && "opacity-60 delay-100")}
    >
      {children(state.found, state.books)}
    </div>
  );
}
