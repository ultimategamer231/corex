import { WriteLink } from "@/components/reads";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { isUuid } from "@corex/product/ids";
import { rows, selectIn } from "@corex/product/queries";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { approveEntry, declineEntry, takeBackEntry } from "@/app/(app)/journal/actions";
import { ConfirmAction } from "@/components/action-form";
import { CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { localDay } from "@/lib/bank/data";
import { getBusiness, getShow } from "@/lib/business";
import { HAND_LOOK } from "@/lib/closing";
import type { BookedLine } from "@/lib/hand-entry";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.closing;
const H = W.hand;
export const metadata: Metadata = { title: H.title };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> };

/** An entry by hand: what it says, who wrote it, and what became of it (FIN-36). */
export default async function ByHandPage({ params, searchParams }: Props) {
  const { supabase, member } = await requireRoles(READERS);
  const [{ id }, { done }, business, show] = await Promise.all([
    params,
    searchParams,
    getBusiness(),
    getShow(),
  ]);
  const entry = isUuid(id)
    ? await supabase.from("hand_entries").select("*").eq("id", id).maybeSingle().then(rows)
    : null;
  if (!entry) notFound();
  const currency = business.main_currency;
  const lines = entry.lines as BookedLine[];
  const names = new Map(
    (
      await selectIn(
        lines.map((l) => l.account),
        (ids) => supabase.from("chart_accounts").select("id, code, name").in("id", ids),
      )
    ).map((a) => [a.id, a]),
  );
  const state = entry.state as keyof typeof H.states;
  const atYearEnd = entry.kind === "year_end";
  const waits = state === "waiting";
  const owner = member.roles.includes("owner");
  const decided = entry.decided_at ? show.day(await localDay(entry.decided_at)) : "";
  const who = entry.decided_name ?? "";
  const story = [
    H.written(entry.made_name, show.day(await localDay(entry.made_at))),
    entry.back_on ? H.backOn(show.day(entry.back_on)) : null,
    state === "booked" && atYearEnd ? H.approvedBy(who, decided) : null,
    state === "declined" ? `${H.declinedBy(who, decided)} ${entry.reason ?? ""}` : null,
    state === "cancelled" ? `${H.takenBackBy(who, decided)} ${entry.reason ?? ""}` : null,
  ].filter(Boolean);
  const side = (key: "debit" | "credit") => lines.reduce((sum, l) => sum + (l[key] ?? 0), 0);
  return (
    <>
      <PageHeader
        title={entry.memo}
        sign={<State look={HAND_LOOK[state] ?? "quiet"}>{H.states[state]}</State>}
        description={`${atYearEnd ? H.kinds.year_end : H.title}, ${show.longDay(entry.entry_date)}`}
        back={
          atYearEnd
            ? { href: "/closing", label: W.title }
            : { href: "/journal", label: words.books.back }
        }
        actions={
          <>
            {entry.entry_id ? (
              <Link
                href={`/journal/${entry.entry_id}`}
                className={buttonVariants({ variant: "secondary" })}
              >
                {H.inJournal}
              </Link>
            ) : null}
            <WriteLink
              href={`/journal/new?like=${entry.id}`}
              className={buttonVariants({ variant: "secondary" })}
            >
              {H.copy}
            </WriteLink>
          </>
        }
      />
      <div className="flex max-w-4xl flex-col gap-5">
        {done && state !== "cancelled" && state !== "declined" ? (
          <Alert tone={waits ? "info" : "success"}>{H.states[state]}.</Alert>
        ) : null}
        <TableScroll
          label={H.lines}
          head={
            <CardHead id="lines" title={H.lines}>
              <p className="w-full text-[15px] text-muted">{story.join(" ")}</p>
            </CardHead>
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{H.account}</Th>
                <Th className="@max-2xl:hidden">{H.note}</Th>
                <Th numeric>{`${H.debit}, ${currency}`}</Th>
                <Th numeric>{`${H.credit}, ${currency}`}</Th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const account = names.get(l.account);
                return (
                  <tr key={i}>
                    <Td>
                      <span className="mr-2.5 text-muted">{account?.code}</span>
                      {account?.name}
                      {l.memo ? (
                        <span className="block text-sm text-muted @2xl:hidden">{l.memo}</span>
                      ) : null}
                    </Td>
                    <Td className="@max-2xl:hidden">{l.memo}</Td>
                    <Td numeric>{l.debit ? show.amount(l.debit, currency) : ""}</Td>
                    <Td numeric>{l.credit ? show.amount(l.credit, currency) : ""}</Td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <Td>{words.books.total}</Td>
                <Td className="@max-2xl:hidden" />
                <Td numeric>{show.amount(side("debit"), currency)}</Td>
                <Td numeric>{show.amount(side("credit"), currency)}</Td>
              </tr>
            </tfoot>
          </Table>
        </TableScroll>
        <div className="flex flex-wrap items-center gap-2.5">
          {waits && owner ? (
            <>
              <ConfirmAction
                action={approveEntry}
                fields={{ id: entry.id }}
                triggerLabel={H.approve}
                triggerVariant="accent"
                triggerSize="md"
                title={H.approveTitle}
                description={H.approveAbout(show.month(entry.entry_date).split(" ").at(-1) ?? "")}
                confirmLabel={H.approve}
                variant="primary"
              />
              <ConfirmAction
                action={declineEntry}
                fields={{ id: entry.id }}
                triggerLabel={H.decline}
                triggerSize="md"
                title={H.declineTitle}
                description={H.declineAbout}
                reasonLabel={H.reason}
                confirmLabel={H.decline}
              />
            </>
          ) : null}
          {waits || (state === "booked" && !atYearEnd) ? (
            <ConfirmAction
              action={takeBackEntry}
              fields={{ id: entry.id }}
              triggerLabel={H.takeBack}
              triggerSize="md"
              title={H.takeBackTitle}
              description={waits ? H.takeBackWaiting : H.takeBackAbout}
              reasonLabel={H.reason}
              confirmLabel={H.takeBack}
            />
          ) : null}
          {state === "booked" && atYearEnd ? <p className="text-muted">{H.fixYearEnd}</p> : null}
        </div>
      </div>
    </>
  );
}
