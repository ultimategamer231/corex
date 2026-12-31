import type { Metadata } from "next";
import Link from "next/link";
import { ExpenseState, LimitLine } from "@/components/money/large";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { CardHead } from "@/components/card";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { pageFrom } from "@/lib/pages";
import { pageHref, readPage } from "@/lib/read-page";
import { RECORDERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.approvals;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<{ page?: string; past?: string }> };
const link =
  "inline-flex min-h-11 min-w-11 items-center py-2 leading-snug font-medium text-primary underline-offset-[3px] hover:underline";

/** Large expenses that wait for a second person, and what became of the others (FIN-52). */
export default async function WaitingPage({ searchParams }: Props) {
  const { supabase } = await requireRoles([...RECORDERS, "auditor"]);
  const [params, show] = await Promise.all([searchParams, getShow()]);
  const read = (waiting: boolean, page: number) =>
    readPage(page, (from, to) => {
      const query = supabase
        .from("expense_requests")
        .select(
          "id, kind, amount_minor, currency, memo, state, asked_name, asked_at, counterparties(name)",
          {
            count: "exact",
          },
        );
      return (waiting ? query.eq("state", "waiting") : query.neq("state", "waiting"))
        .order("asked_at", { ascending: waiting })
        .order("id")
        .range(from, to);
    });
  const [waiting, past] = await Promise.all([
    read(true, pageFrom(params.page)),
    read(false, pageFrom(params.past)),
  ]);
  const table = (
    id: string,
    title: string,
    { list, total, page }: typeof waiting,
    name: "page" | "past",
  ) => (
    <TableScroll
      label={title}
      head={<CardHead id={id} title={title} line={list.length === 0} />}
      foot={
        <Pages
          label={title}
          page={page}
          total={total}
          hrefFor={pageHref("/transactions/waiting", {}, { name })}
        />
      }
    >
      {list.length === 0 ? (
        <p className="px-4 py-5 text-muted sm:px-6">{W.waitingNone}</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th className="@max-xl:hidden">{W.askedOn}</Th>
              <Th>{W.what}</Th>
              <Th className="@max-2xl:hidden">{W.who}</Th>
              {name === "past" ? <Th className="@max-xl:hidden">{W.state}</Th> : null}
              <Th numeric>{W.amount}</Th>
            </tr>
          </thead>
          <tbody>
            {list.map((q) => (
              <tr key={q.id}>
                <Td className="whitespace-nowrap @max-xl:hidden">{show.day(q.asked_at)}</Td>
                <Td className="py-1">
                  <Link className={link} href={`/transactions/waiting/${q.id}`}>
                    {q.counterparties?.name ?? W.kinds[q.kind as keyof typeof W.kinds]}
                  </Link>
                  <span className="-mt-1.5 block pb-1.5 text-sm text-muted">
                    {[q.counterparties ? W.kinds[q.kind as keyof typeof W.kinds] : "", q.memo]
                      .filter(Boolean)
                      .join(". ")}
                    <span className="block @2xl:hidden">{q.asked_name}</span>
                  </span>
                  {name === "past" ? (
                    <span className="mb-2 block @xl:hidden">
                      <ExpenseState state={q.state} />
                    </span>
                  ) : null}
                </Td>
                <Td className="@max-2xl:hidden">{q.asked_name}</Td>
                {name === "past" ? (
                  <Td className="@max-xl:hidden">
                    <ExpenseState state={q.state} />
                  </Td>
                ) : null}
                <Td numeric className="font-semibold whitespace-nowrap">
                  {show.money(q.amount_minor, q.currency)}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </TableScroll>
  );
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about}
        back={{ href: "/transactions", label: words.money.title }}
      />
      <div className="flex flex-col gap-5">
        <LimitLine />
        {table("waiting", W.waiting, waiting, "page")}
        {past.total > 0 ? table("answered", W.answered, past, "past") : null}
      </div>
    </>
  );
}
