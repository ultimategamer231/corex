"use client";

import { Button } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { Reveal } from "./reveal";

/** "A, B and C" */
const listed = (names: string[]) => names.join(", ").replace(/, ([^,]*)$/, " and $1");

/** How many systems the home page shows before the visitor asks for the rest. */
const FIRST = 3;

/**
 * The systems on the home page: three at first, the rest on the same page with one
 * button that names them. The hidden cards are in the page, so search engines read them.
 */
export function SoftwareList({
  items,
}: {
  items: { key: string; name: string; card: React.ReactNode }[];
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const more = items.slice(FIRST);
  const names = more.map((m) => m.name);
  return (
    <div className="flex flex-col gap-8">
      <ul id="demos" className="grid scroll-mt-24 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {items.slice(0, FIRST).map((item, i) => (
          <Reveal as="li" key={item.key} delay={i * 0.08} className="md:max-lg:last:col-span-2">
            {item.card}
          </Reveal>
        ))}
      </ul>
      {more.length ? (
        <>
          <ul
            id={id}
            hidden={!open}
            className={cn("-mt-2 gap-6 md:grid-cols-2 lg:grid-cols-3", open && "grid")}
          >
            {more.map((item, i) => (
              <li
                key={item.key}
                className="rise-in"
                style={{ "--d": `${i * 60}ms` } as React.CSSProperties}
              >
                {item.card}
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            className="h-auto min-h-12 self-center py-2.5 whitespace-normal"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => {
              setOpen(!open);
            }}
          >
            <span>
              {open ? "Show fewer systems" : `Show ${more.length} more: ${listed(names)}`}
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-5 shrink-0 transition-transform duration-200 motion-reduce:transition-none",
                open && "rotate-180",
              )}
            />
          </Button>
        </>
      ) : null}
    </div>
  );
}
