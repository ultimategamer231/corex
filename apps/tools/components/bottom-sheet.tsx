"use client";

import { SheetContent, SheetTitle } from "@corex/ui/components/sheet";
import * as React from "react";

/** A window that comes from below on phones and stands in the middle on wide screens. */
export function BottomSheet({
  title,
  children,
  ...props
}: Omit<React.ComponentProps<typeof SheetContent>, "title"> & { title: string }) {
  // These windows open by a tap somewhere on the page, so the way back is remembered here.
  const opener = React.useRef<Element | null>(null);
  return (
    <SheetContent
      onOpenAutoFocus={() => {
        opener.current = document.activeElement;
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        const before = opener.current;
        const back =
          before instanceof HTMLElement && before !== document.body && before.isConnected
            ? before
            : document.getElementById("main");
        back?.focus({ preventScroll: true });
      }}
      side="bottom"
      // Every window here says what it does in its title and first line.
      aria-describedby={undefined}
      className="gap-0 px-5 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:inset-x-auto sm:bottom-1/2 sm:left-1/2 sm:w-[480px] sm:-translate-x-1/2 sm:translate-y-1/2 sm:rounded-3xl sm:border"
      {...props}
    >
      <SheetTitle className="text-[26px] leading-[1.12] font-extrabold tracking-[-0.03em]">
        {title}
      </SheetTitle>
      {children}
    </SheetContent>
  );
}
