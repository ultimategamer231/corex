import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { cn } from "@corex/ui/lib/utils";
import { Check as CheckIcon, Circle, CircleAlert, Clock } from "lucide-react";
import Link from "next/link";
import { FormField } from "@/components/action-form";
import { Card, CardHead } from "@/components/card";
import type { Check } from "@/lib/closing";
import { words } from "@/words";

const W = words.closing;
const LOOK = {
  done: ["bg-primary text-white", CheckIcon],
  open: ["bg-warning-subtle text-warning", Circle],
  must: ["bg-danger-subtle text-danger", CircleAlert],
  info: ["bg-surface-muted text-ink-soft", Clock],
} as const;

/**
 * What has to be done before a month closes (FIN-33). What is open has a field for the reason, when the
 * month can be closed; the list then stands inside the form.
 */
export function Checklist({ checks, reasons }: { checks: Check[]; reasons: boolean }) {
  const count = checks.filter((c) => c.state !== "info");
  const done = count.filter((c) => c.state === "done").length;
  return (
    <Card aria-labelledby="checks">
      <CardHead id="checks" title={done === count.length ? W.ready : W.notReady} line>
        <p className="font-semibold">{W.of(done, count.length)}</p>
      </CardHead>
      <ul className="divide-y divide-border">
        {checks.map((c) => {
          const [colors, Icon] = LOOK[c.state];
          return (
            <li key={c.key} className="px-4 py-3 sm:px-6">
              <div className="flex items-center gap-3 sm:gap-4">
                <span
                  aria-hidden="true"
                  className={cn("grid size-8 shrink-0 place-items-center rounded-full", colors)}
                >
                  <Icon className="size-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">{c.title}</h3>
                  <p className="text-[15px] text-muted">{c.about}</p>
                </div>
                <span className="text-[15px] font-semibold whitespace-nowrap max-sm:sr-only">
                  {W[c.state]}
                </span>
                {c.href ? (
                  <Link
                    href={c.href}
                    aria-label={W.fixLabel(c.title)}
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                  >
                    {W.fix}
                  </Link>
                ) : null}
              </div>
              {reasons && c.state === "open" ? (
                <FormField name={`why-${c.key}`} label={W.why} className="mt-3 sm:ml-12">
                  <Input maxLength={500} autoComplete="off" />
                </FormField>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
