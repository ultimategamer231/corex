import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { PageHeader } from "@corex/ui/components/page-header";
import { Stat } from "@corex/ui/components/stat";
import { longDay, personName } from "@corex/product/format";
import { Pill, Send, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { dayBounds } from "@/lib/clinic";
import { canServe, COUNTER_STATE, counters, isLow, loadStock, pharmacyList } from "@/lib/pharmacy";
import type { Session } from "@/lib/session";

/** The pharmacist's day: who waits at the counter, and what is running low. */
export async function PharmacyDay({
  session: { supabase },
  title,
  today,
  timezone,
}: {
  session: Session;
  title: string;
  today: string;
  timezone: string;
}) {
  const [lines, stock, given] = await Promise.all([
    pharmacyList(supabase, "open"),
    loadStock(supabase),
    pharmacyList(supabase, "done", dayBounds(today, timezone).start),
  ]);
  const list = counters(lines);
  const active = stock.filter((m) => m.active);
  return (
    <>
      <PageHeader
        title={title}
        description={longDay(today)}
        actions={
          <Link className={buttonVariants({ variant: "accent" })} href="/pharmacy">
            <Pill aria-hidden="true" />
            Give out medicines
          </Link>
        }
      />
      <div className="flex flex-col gap-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat
            icon={<Pill />}
            label="To give out"
            value={list.filter(canServe).length}
            detail="New, or paid and ready"
            href="/pharmacy"
          />
          <Stat
            icon={<TriangleAlert />}
            label="Running low"
            value={active.filter(isLow).length}
            href="/pharmacy/stock?list=order"
          />
          <Stat
            icon={<Send />}
            label="Medicines given today"
            value={given.filter((l) => l.state === "given").length}
            href="/pharmacy/given"
          />
        </div>
        <Panel
          title="Next at the pharmacy"
          id="next"
          link={{ href: "/pharmacy", label: "See all" }}
        >
          {list.length === 0 ? (
            <p className="text-muted">Nobody waits. New prescriptions appear here.</p>
          ) : (
            <ul className="-my-2 flex flex-col divide-y divide-border">
              {list.slice(0, 6).map((c) => {
                const [line] = c.lines;
                const state = COUNTER_STATE[c.state];
                return line ? (
                  <li
                    key={c.encounter}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <span>
                      <Link
                        className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                        href={`/pharmacy?open=${c.encounter}`}
                      >
                        {personName(line)}
                      </Link>
                      <span className="ml-3 text-sm text-muted">
                        {c.lines.length} {c.lines.length === 1 ? "medicine" : "medicines"}
                      </span>
                    </span>
                    <Badge variant={state.variant}>{state.label}</Badge>
                  </li>
                ) : null;
              })}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
