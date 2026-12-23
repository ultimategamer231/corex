"use client";

import { Button } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { ArrowRight, ChartColumn, GraduationCap, Stethoscope } from "lucide-react";
import type * as React from "react";
import type { ProductSlug } from "@/content/products";

const icons = { school: GraduationCap, clinic: Stethoscope, finance: ChartColumn } as const;

export type DemoChoice = { slug: ProductSlug; name: string; audience: string; href: string };

/** "Try a live demo" where no system is chosen yet: pick one, then straight to its sign-in page. */
export function TryDemoDialog({
  choices,
  children = "Try a live demo",
  ...button
}: { choices: DemoChoice[]; children?: React.ReactNode } & Pick<
  React.ComponentProps<typeof Button>,
  "variant" | "size" | "className"
>) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="accent" {...button}>
          {children}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <div className="flex flex-col gap-1">
          <DialogTitle className="font-display text-2xl leading-tight font-bold">
            Which system would you like to try?
          </DialogTitle>
          <DialogDescription className="text-[15px] text-muted">
            You go straight to the demo. No sign-up.
          </DialogDescription>
        </div>
        <ul className="flex flex-col gap-2.5">
          {choices.map((choice) => {
            const Icon = icons[choice.slug];
            return (
              <li key={choice.slug}>
                <a
                  href={choice.href}
                  className="nudge flex min-h-[72px] items-center gap-4 rounded-xl border border-border px-4 py-3 transition-colors duration-150 hover:border-primary hover:bg-surface"
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg bg-tint text-primary"
                  >
                    <Icon className="size-5" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-display text-[17px] font-bold text-ink">
                      {choice.name}
                    </span>
                    <span className="text-sm text-muted">{choice.audience}</span>
                  </span>
                  <ArrowRight className="size-5 shrink-0 text-primary" aria-hidden="true" />
                </a>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
