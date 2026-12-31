import { rows } from "@corex/product/queries";
import Link from "next/link";
import { LargeNote } from "@/components/money/large";
import { StaffMoney } from "@/components/money/staff-money";
import { Card, CardHead, MoreLink } from "@/components/card";
import { numberLink } from "@/components/journal-table";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { loadStaffMoney } from "@/lib/finance";
import { maySell } from "@/lib/selling";
import type { Session } from "@/lib/session";
import { words } from "@/words";
import { Quick } from "./owner-home";

const W = words.home;

/** Staff write down money in and out, and see only their own entries. */
export async function StaffHomePage({ session }: { session: Session }) {
  const [show, sells, held, recent] = await Promise.all([
    getShow(),
    maySell(),
    loadStaffMoney(session.supabase),
    session.supabase
      .from("money_entries")
      .select(
        "id, kind, entry_date, amount_minor, currency, status, money_entry_parts(chart_accounts(name))",
      )
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id")
      .limit(8)
      .then(rows),
  ]);
  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <Quick sells={sells} />
      <LargeNote />
      {held.length > 0 ? (
        <Card aria-labelledby="holding-title">
          <CardHead id="holding-title" title={W.holding} line>
            <p className="w-full text-[15px] text-muted">{W.holdingAbout}</p>
          </CardHead>
          <StaffMoney rows={held} page={1} hrefFor={() => "/"} office={false} />
        </Card>
      ) : null}
      <TableScroll
        label={W.yours}
        head={
          <CardHead id="yours-title" title={W.yours}>
            {recent.length > 0 ? <MoreLink href="/transactions">{W.yoursAll}</MoreLink> : null}
          </CardHead>
        }
      >
        {recent.length === 0 ? (
          <p className="px-4 pb-5 text-muted sm:px-6">{W.yoursNone}</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{W.date}</Th>
                <Th>{W.what}</Th>
                <Th numeric>{W.amount}</Th>
              </tr>
            </thead>
            <tbody>
              {recent.map((t) => (
                <tr key={t.id}>
                  <Td className="whitespace-nowrap">{show.shortDay(t.entry_date)}</Td>
                  <Td className="py-0">
                    <Link className={numberLink} href={`/transactions/${t.id}`}>
                      {t.money_entry_parts
                        .map((p) => p.chart_accounts?.name)
                        .filter(Boolean)
                        .join(", ") || (t.kind === "in" ? W.in : W.out)}
                    </Link>
                  </Td>
                  <Td
                    numeric
                    className={t.status === "void" ? "text-muted line-through" : undefined}
                  >
                    {show.money(t.kind === "out" ? -t.amount_minor : t.amount_minor, t.currency)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </TableScroll>
    </div>
  );
}
