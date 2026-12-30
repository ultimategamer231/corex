import { buttonVariants } from "@corex/ui/components/button";
import { Clock } from "lucide-react";
import Link from "next/link";
import { Card, CardHead, MoreLink } from "@/components/card";
import type { OwnerHome } from "@/lib/home";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.home;

/** What the business owes suppliers, and the three bills to pay next. */
export function YouOwe({
  home,
  currency,
  show,
}: {
  home: OwnerHome;
  currency: string;
  show: Show;
}) {
  return (
    <Card aria-labelledby="owe-title">
      <CardHead
        id="owe-title"
        title={W.youOwe}
        figure={show.money(home.owe.total, currency)}
        line={home.next.length > 0}
      >
        <MoreLink href="/bills">{W.allBills}</MoreLink>
      </CardHead>
      {home.next.length === 0 ? (
        <p className="px-4 pb-5 text-muted sm:px-6">{W.youOweNobody}</p>
      ) : (
        <ul>
          {home.next.map((bill) => {
            const late = bill.due_date < home.today;
            return (
              <li
                key={bill.id}
                className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0 sm:px-6"
              >
                <div className="min-w-0 flex-1">
                  <p className="leading-snug">{bill.name}</p>
                  <p
                    className={`mt-0.5 flex items-center gap-1.5 text-sm ${late ? "font-semibold text-danger" : "text-muted"}`}
                  >
                    {late ? <Clock className="size-3.5 shrink-0" aria-hidden="true" /> : null}
                    {(late ? W.billLate : W.billDue)(show.shortDay(bill.due_date))}
                  </p>
                </div>
                <p className="font-semibold whitespace-nowrap">{show.money(bill.base, currency)}</p>
                <Link
                  href={`/bills/${bill.id}`}
                  aria-label={W.openBill(bill.name)}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  {W.open}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
