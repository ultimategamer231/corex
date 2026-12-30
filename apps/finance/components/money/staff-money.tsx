import { WriteLink } from "@/components/reads";
import { buttonVariants } from "@corex/ui/components/button";
import Link from "next/link";
import { Pages } from "@/components/pages";
import { getShow } from "@/lib/business";
import type { StaffMoneyRow } from "@/lib/finance";
import { pageOf } from "@/lib/pages";
import { words } from "@/words";

const W = words.accounts;

/** Who holds money to buy something, and what can happen with it next (FIN-72). */
export async function StaffMoney({
  rows,
  page,
  hrefFor,
  office,
}: {
  rows: StaffMoneyRow[];
  page: number;
  hrefFor: (page: number) => string;
  /** The office takes change back; staff write down their own receipts. */
  office: boolean;
}) {
  if (rows.length === 0) return <p className="px-4 py-5 text-muted sm:px-6">{W.staffNone}</p>;
  const show = await getShow();
  return (
    <>
      <ul className="divide-y divide-border">
        {pageOf(rows, page).map((s) => {
          const owed = s.balance < 0;
          const forWhom = <span className="sr-only">{W.forPerson(s.person)}</span>;
          return (
            <li
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-6"
            >
              <div className="min-w-40 flex-1">
                {office ? (
                  <Link
                    href={`/transactions?account=${s.id}`}
                    className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline"
                  >
                    {s.person}
                  </Link>
                ) : (
                  <span className="font-medium">{s.person}</span>
                )}
              </div>
              <p className="font-semibold tabular-nums">
                {owed
                  ? W.youOwe(show.money(-s.balance, s.currency))
                  : show.money(s.balance, s.currency)}
              </p>
              <div className="flex flex-wrap gap-2 max-sm:w-full">
                <WriteLink
                  href={`/transactions/new?type=expense&from=${s.id}`}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  {W.receipt}
                  {forWhom}
                </WriteLink>
                {office ? (
                  <WriteLink
                    href={`/transactions/new?type=transfer&${owed ? "to" : "from"}=${s.id}`}
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                  >
                    {owed ? W.payBack : W.change}
                    {forWhom}
                  </WriteLink>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <Pages label={W.staff} page={page} total={rows.length} hrefFor={hrefFor} />
    </>
  );
}
