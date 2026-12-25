import { formatPhone } from "@corex/core/phone";
import { money } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { cleanSearch, phonePart } from "@corex/product/search";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { ReceiptText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MoneyToCheck, RateButton } from "@/components/bill-parts";
import { Find } from "@/components/find";
import { Pills } from "@/components/pills";
import { Cell, Head, HotelTable } from "@/components/table";
import { must } from "@/lib/action";
import { getRate } from "@/lib/bill";
import { shortDay, stayWords } from "@/lib/days";
import { balanceWords, BILLS, type BillsShow, isBillsShow, rateWords } from "@/lib/money";
import { DESK, OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import type { HotelDb } from "@/lib/supabase";
import { getToday } from "@/lib/today";

export const metadata: Metadata = { title: "Bills" };

type Params = { q?: string; show?: string; page?: string };

function listOf(supabase: HotelDb, show: BillsShow, search: string) {
  const query = supabase.from("bill_list").select("*", { count: "exact" });
  if (search) {
    const phone = phonePart(search);
    return query.or(
      phone
        ? `guest_phone.ilike.*${phone}*,number.ilike.*${phone}*`
        : `guest_name.ilike.*${search}*,number.ilike.*${search}*`,
    );
  }
  if (show === "here") return query.eq("status", "in");
  // A restaurant bill that was paid with mobile money only waits for the front desk to look.
  if (show === "open")
    return (
      query
        .neq("status", "in")
        .or("open_minor.gt.0,and(kind.eq.stay,balance_minor.gt.0)")
        // The invoice of a month that is not sent yet is nobody's debt.
        .or("kind.neq.company,sent_at.not.is.null")
        // An event that is still to come pays by its day.
        .or("kind.neq.event,status.neq.booked")
    );
  if (show === "back") return query.not("status", "in", "(booked,in)").lt("balance_minor", 0);
  return query;
}

export default async function BillsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const { supabase, member } = await requireRoles(DESK);
  const params = await searchParams;
  const show: BillsShow = isBillsShow(params.show) ? params.show : "here";
  const search = cleanSearch(params.q ?? "");
  const page = pageFrom(params.page);
  must(await supabase.rpc("catch_up"));
  const [rate, today, toCheck, result, ...counts] = await Promise.all([
    getRate(),
    getToday(),
    supabase
      .from("bill_payments")
      .select("id, bill_id, receipt, method, currency, amount_minor, whole_minor, reference")
      .eq("state", "to_check")
      .is("part_of", null)
      .order("taken_at")
      .limit(100)
      .then(rows),
    listOf(supabase, show, search)
      .order("until_date", { ascending: show === "here" && !search })
      .order("number")
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    ...(Object.keys(BILLS) as BillsShow[]).map(async (key) => {
      const { count, error } = await listOf(supabase, key, "").limit(1);
      if (error) throw new Error(error.message);
      return count ?? 0;
    }),
  ]);
  const bills = rows(result);
  const names = new Map(
    toCheck.length === 0
      ? []
      : (
          await supabase
            .from("bill_list")
            .select("id, guest_name")
            .in("id", [...new Set(toCheck.map((p) => p.bill_id))])
            .then(rows)
        ).map((b) => [b.id, b.guest_name]),
  );
  const link = (p: Params) =>
    `/bills?${new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString()}`;
  const roomsOf = (b: (typeof bills)[number]) =>
    `${b.room_numbers?.includes(",") ? "Rooms" : "Room"} ${b.room_numbers}`;
  const daysOf = (b: (typeof bills)[number]) =>
    b.kind === "stay"
      ? stayWords(b.from_date ?? "", b.until_date ?? "", b.from_date === b.until_date)
      : b.detail;
  const payBy = (b: (typeof bills)[number]) => b.pay_by ?? b.due ?? "";
  const left = (balance: number | null, currency: string) => {
    const words = balanceWords(balance ?? 0);
    return words.amount === 0 ? (
      <span className="text-ink-soft">Paid</span>
    ) : (
      <>
        <span className="font-bold">{money(words.amount, currency)}</span>
        {(balance ?? 0) < 0 ? <span className="block text-sm text-muted">to give back</span> : null}
      </>
    );
  };
  return (
    <>
      <PageHeader
        title="Bills"
        description="Every night is added by itself, once"
        actions={
          memberHas(member, OFFICE) ? (
            <RateButton rate={rate?.lrd_per_usd ?? null} />
          ) : rate ? (
            <p className="text-[15px] font-semibold">Rate today: {rateWords(rate.lrd_per_usd)}</p>
          ) : undefined
        }
      />
      {toCheck.length > 0 && !search && page === 1 ? (
        <Panel
          id="check"
          title="Look for this money"
          caption="It counts when somebody has seen it in the account"
          className="mb-6"
        >
          <MoneyToCheck payments={toCheck} guestOf={(id) => names.get(id) ?? "a guest"} />
        </Panel>
      ) : null}
      <div className="mb-5 flex flex-col gap-4">
        <Find label="Guest, phone or booking number" value={params.q ?? ""} />
        {search ? (
          <p className="text-[15px] text-ink-soft">
            {result.count ?? 0} found for <strong>{params.q}</strong>, in all bills.{" "}
            <Link href="/bills" className="font-semibold text-primary underline">
              Show the guests here now
            </Link>
          </p>
        ) : (
          <Pills
            label="Show"
            items={(Object.keys(BILLS) as BillsShow[]).map((key, i) => ({
              href: link({ show: key }),
              label: BILLS[key],
              count: counts[i],
              active: key === show,
            }))}
          />
        )}
      </div>
      {bills.length === 0 ? (
        <EmptyState
          icon={<ReceiptText />}
          title={search ? "Nothing found" : "No bills here"}
          description={
            search
              ? "Try the last name, a part of the phone number or the booking number."
              : "Every booking has a bill. It appears here when it belongs in this list."
          }
        />
      ) : (
        <>
          <HotelTable label="Bills" className="hidden md:block">
            <Head
              columns={[
                "Guest",
                "Stay",
                "Rooms",
                { label: "Total", right: true },
                { label: "Paid", right: true },
                { label: "Left to pay", right: true },
              ]}
            />
            <tbody>
              {bills.map((b) => (
                <tr key={b.id}>
                  <Cell>
                    <Link
                      href={`/bills/${b.id}`}
                      className="inline-flex min-h-11 min-w-32 items-center py-2 font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      {b.guest_name}
                    </Link>
                    <p className="-mt-2 text-sm text-muted">{b.number}</p>
                  </Cell>
                  <Cell className="whitespace-nowrap">
                    {daysOf(b)}
                    {payBy(b) && (b.balance_minor ?? 0) > 0 ? (
                      <span
                        className={
                          payBy(b) < today
                            ? "block text-sm font-bold text-warning"
                            : "block text-sm text-muted"
                        }
                      >
                        {payBy(b) < today ? "Should have paid" : "Pays"} by {shortDay(payBy(b))}
                      </span>
                    ) : null}
                  </Cell>
                  <Cell className="font-semibold">{b.room_numbers}</Cell>
                  <Cell right>
                    {money((b.charged_minor ?? 0) + (b.discount_minor ?? 0), b.currency)}
                  </Cell>
                  <Cell right>{money(b.paid_minor, b.currency)}</Cell>
                  <Cell right>{left(b.balance_minor, b.currency)}</Cell>
                </tr>
              ))}
            </tbody>
          </HotelTable>
          <CardList label="Bills">
            {bills.map((b) => (
              <CardListItem
                key={b.id}
                title={
                  <Link
                    href={`/bills/${b.id}`}
                    className="inline-flex min-h-11 items-center font-semibold text-primary"
                  >
                    {b.guest_name}
                  </Link>
                }
                badge={<span className="text-right">{left(b.balance_minor, b.currency)}</span>}
              >
                {b.room_numbers ? <span>{roomsOf(b)}</span> : null}
                <span>{daysOf(b)}</span>
                <span>{b.number}</span>
                {b.guest_phone ? <span>{formatPhone(b.guest_phone)}</span> : null}
              </CardListItem>
            ))}
          </CardList>
          <Pagination
            page={page}
            total={result.count ?? 0}
            hrefFor={(p) => link({ q: params.q, show: params.show, page: String(p) })}
            className="mt-5"
          />
        </>
      )}
    </>
  );
}
