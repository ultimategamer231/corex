import { buttonVariants } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { Clock } from "lucide-react";
import Link from "next/link";
import { Card, CardHead, MoreLink } from "@/components/card";
import type { OwnerHome } from "@/lib/home";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.home;
const COLORS = ["bg-late-0", "bg-late-1", "bg-late-2", "bg-late-3"];

/** What customers owe, by how late it is, and the three who are latest. */
export function WhoOwes({
  home,
  currency,
  show,
}: {
  home: OwnerHome;
  currency: string;
  show: Show;
}) {
  const { total, parts } = home.owed;
  return (
    <Card aria-labelledby="owes-title">
      <CardHead id="owes-title" title={W.owes} figure={show.money(total, currency)}>
        <MoreLink href="/invoices">{W.allInvoices}</MoreLink>
      </CardHead>
      {total === 0 ? (
        <p className="px-4 pb-5 text-muted sm:px-6">{W.owesNobody}</p>
      ) : (
        <div className="px-4 pb-4 sm:px-6">
          <div aria-hidden="true" className="flex h-4 gap-0.5 overflow-hidden rounded-[4px]">
            {parts.map((part, i) =>
              part > 0 ? (
                <span
                  key={i}
                  className={cn("min-w-1", COLORS[i])}
                  style={{ flexGrow: part / total }}
                />
              ) : null,
            )}
          </div>
          <dl className="mt-3 grid gap-x-7 gap-y-1.5 sm:grid-cols-2 xl:grid-cols-1">
            {parts.map((part, i) => (
              <div key={i} className="flex items-center gap-2.5 text-[15px]">
                <dt className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "border-late-3/40 size-3 shrink-0 rounded-[3px] border",
                      COLORS[i],
                    )}
                  />
                  {W.buckets[i]}
                </dt>
                <dd className="font-semibold whitespace-nowrap">{show.money(part, currency)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {home.latest.length > 0 ? (
        <ul className="border-t border-border">
          {home.latest.map((c) => (
            <li
              key={c.id}
              className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0 sm:px-6"
            >
              <div className="min-w-0 flex-1">
                <p className="leading-snug">{c.name}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-danger">
                  <Clock className="size-3.5" aria-hidden="true" />
                  {W.daysLate(c.late)}
                </p>
              </div>
              <p className="font-semibold whitespace-nowrap">{show.money(c.base, currency)}</p>
              <Link
                href={`/invoices/${c.invoice}`}
                aria-label={W.openInvoice(c.name)}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                {W.open}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
