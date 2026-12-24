import { formatDateTime } from "@corex/core/dates";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, Pagination, pageFrom } from "@corex/ui/components/pagination";
import { TabLinks } from "@corex/ui/components/tab-links";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { Check, CircleDashed, ShieldCheck, Undo2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type * as React from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { getSettings } from "@/lib/org";
import {
  loadRefunds,
  methodLabel,
  REFUND_TABS,
  refundFacts,
  type RefundRow,
  type RefundTab,
} from "@/lib/refunds";
import { ADMIN, BILL_VIEW } from "@/lib/roles";
import { memberHas, requireRoles, type Session } from "@/lib/session";
import { refundsWaiting } from "@/lib/waiting";
import { approveRefund, refuseRefund } from "./actions";

export const metadata: Metadata = { title: "Refunds" };

type Props = { searchParams: Promise<{ tab?: string; open?: string; page?: string }> };

const EMPTY: Record<RefundTab, string> = {
  waiting: "Nothing is waiting for an answer.",
  approved: "No refund was approved yet.",
  refused: "No refund was refused.",
};

/** The cashier asks, the Admin decides, and both names stay on the record (CLN-30). */
export default async function RefundsPage({ searchParams }: Props) {
  const session = await requireRoles(BILL_VIEW);
  const { supabase, member } = session;
  const { timezone } = await getSettings();
  const params = await searchParams;
  const tab = (Object.keys(REFUND_TABS) as RefundTab[]).find((t) => t === params.tab) ?? "waiting";
  const page = pageFrom(params.page);
  const [{ list, count }, waiting] = await Promise.all([
    loadRefunds(supabase, tab, (page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    refundsWaiting(),
  ]);
  const open = list.find((r) => r.id === params.open) ?? list[0];
  const href = (values: Record<string, string>) =>
    `/refunds?${new URLSearchParams({ ...(tab === "waiting" ? {} : { tab }), ...values })}`;
  return (
    <>
      <PageHeader
        title="Refunds"
        description="The cashier asks. The Admin decides."
        actions={
          <Link className={buttonVariants({ variant: "secondary" })} href="/reports?report=refunds">
            Refund report
          </Link>
        }
      />
      <AutoRefresh />
      <TabLinks
        label="Refunds"
        className="mb-6"
        tabs={(Object.keys(REFUND_TABS) as RefundTab[]).map((t) => ({
          href: t === "waiting" ? "/refunds" : `/refunds?tab=${t}`,
          label: t === "waiting" && waiting ? `Waiting (${waiting})` : REFUND_TABS[t],
          active: t === tab,
        }))}
      />
      {open ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,1fr)]">
          <div className="flex min-w-0 flex-col gap-5">
            <TableScroll label={`${REFUND_TABS[tab]} refunds`}>
              <Table>
                <thead>
                  <tr>
                    <Th>Patient</Th>
                    <Th>What for</Th>
                    <Th>Asked</Th>
                    <Th className="text-right">Amount</Th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.id} className={cn(r.id === open.id && "bg-tint")}>
                      <Td>
                        <Link
                          className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                          href={`${href({ ...(page > 1 ? { page: String(page) } : {}), open: r.id })}#refund`}
                          aria-current={r.id === open.id ? "true" : undefined}
                        >
                          {r.patient.name}
                        </Link>
                        <p className="text-sm text-muted">{r.patient.number}</p>
                      </Td>
                      <Td>
                        <p className="font-semibold">{r.what}</p>
                        <p className="text-sm text-muted">{r.reason}</p>
                      </Td>
                      <Td className="whitespace-nowrap">{formatDateTime(r.asked_at, timezone)}</Td>
                      <Td className="text-right font-bold whitespace-nowrap">
                        {money(r.amount_minor, r.currency)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </TableScroll>
            <Pagination page={page} total={count} hrefFor={(n) => href({ page: String(n) })} />
            <p className="flex gap-3 rounded-xl bg-surface-muted p-4 text-[15px] text-ink-soft">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
              Whoever took the money cannot approve giving it back. Every refund stays on the record
              with both names.
            </p>
          </div>
          <Detail
            refund={open}
            session={session}
            timezone={timezone}
            admin={memberHas(member, ADMIN)}
          />
        </div>
      ) : (
        <EmptyState icon={<Undo2 />} title="No refunds here" description={EMPTY[tab]} />
      )}
    </>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <dt className="shrink-0 text-ink-soft">{label}</dt>
      <dd className="min-w-0 text-right font-semibold break-words">{children}</dd>
    </div>
  );
}

async function Detail({
  refund,
  session: { supabase, member },
  timezone,
  admin,
}: {
  refund: RefundRow;
  session: Session;
  timezone: string;
  admin: boolean;
}) {
  const facts = await refundFacts(supabase, refund);
  const c = refund.currency;
  const waiting = refund.status === "waiting";
  const own = refund.asked_by === member.userId || facts.takenBy.has(member.userId);
  const back = waiting ? facts.back : Number(refund.paid_back_minor ?? refund.amount_minor);
  return (
    <section
      id="refund"
      aria-labelledby="refund-title"
      className="flex scroll-mt-24 flex-col gap-4 rounded-xl border border-border bg-background p-5 sm:p-6"
    >
      <div>
        <h2 id="refund-title" className="font-display text-xl font-bold">
          {refund.patient.name}
        </h2>
        <p className="text-[15px] text-muted">
          {refund.patient.number}. Asked by {refund.askedBy},{" "}
          {formatDateTime(refund.asked_at, timezone)}
        </p>
      </div>
      <p className="font-display text-4xl font-extrabold">{money(refund.amount_minor, c)}</p>
      <dl className="flex flex-col divide-y divide-border">
        <Fact label="What for">{refund.what}</Fact>
        <Fact label="Bill">
          <Link
            className="-my-2.5 inline-flex min-h-11 min-w-11 items-center justify-end py-2.5 text-primary underline"
            href={`/billing/${refund.invoice_id}`}
          >
            No. {refund.invoices?.number}
          </Link>
        </Fact>
        {facts.receipts.length ? <Fact label="Receipt">{facts.receipts.join(", ")}</Fact> : null}
        {facts.methods.length ? <Fact label="Paid by">{facts.methods.join(", ")}</Fact> : null}
        {facts.charge ? (
          <Fact
            label={
              ["product", "medicine"].includes(facts.charge.source)
                ? "Was it given?"
                : "Was it done?"
            }
          >
            <Badge variant={facts.charge.done_at ? "warning" : "neutral"}>
              {facts.charge.done_at ? (
                <Check aria-hidden="true" className="size-3.5" />
              ) : (
                <CircleDashed aria-hidden="true" className="size-3.5" />
              )}
              {facts.charge.done_at ? "Yes" : "No"}
            </Badge>
          </Fact>
        ) : null}
        {refund.kind === "payment" ? (
          <Fact label="What happens">The payment is cancelled and the bill is owed again</Fact>
        ) : (
          <>
            {back === Number(refund.amount_minor) && refund.status !== "refused" ? null : (
              <Fact label={waiting ? "Goes back to the patient" : "Given back"}>
                {money(refund.status === "refused" ? 0 : back, c)}
              </Fact>
            )}
            {back > 0 && refund.status !== "refused" ? (
              <Fact label={waiting ? "Give back by" : "Given back by"}>
                {methodLabel(refund.method)}
                {refund.reference ? `, ${refund.reference}` : ""}
              </Fact>
            ) : null}
          </>
        )}
        <Fact label="Reason">{refund.reason}</Fact>
        {waiting ? null : (
          <Fact label={refund.status === "approved" ? "Approved by" : "Refused by"}>
            {refund.decidedBy}, {formatDateTime(refund.decided_at ?? refund.asked_at, timezone)}
          </Fact>
        )}
        {refund.decision_note ? <Fact label="Answer">{refund.decision_note}</Fact> : null}
      </dl>
      {!waiting ? null : !admin ? (
        <p className="text-[15px] text-muted">Waiting for the Admin.</p>
      ) : own ? (
        <p className="rounded-lg bg-warning-subtle px-4 py-3 text-[15px] font-semibold text-warning">
          You asked for this or took the money, so another Admin has to decide.
        </p>
      ) : (
        <div className="flex flex-wrap gap-3">
          <ConfirmAction
            action={refuseRefund}
            fields={{ id: refund.id }}
            triggerLabel="Refuse"
            triggerSize="md"
            title="Refuse this refund?"
            description="Nothing changes on the bill. The cashier sees your answer."
            confirmLabel="Refuse"
            reasonLabel="Why not"
          />
          <ConfirmAction
            action={approveRefund}
            fields={{ id: refund.id, currency: c }}
            triggerLabel="Approve"
            triggerVariant="accent"
            triggerSize="md"
            title={refund.kind === "payment" ? "Cancel this payment?" : "Approve this refund?"}
            description={
              refund.kind === "payment"
                ? `The payment of ${money(refund.amount_minor, c)} is marked void and the bill is owed again. This cannot be undone.`
                : back > 0
                  ? `The cashier gives ${money(back, c)} back to the patient. This cannot be undone.`
                  : `${money(refund.amount_minor, c)} comes off the bill and nothing is given back, because it was not paid yet. This cannot be undone.`
            }
            confirmLabel="Approve"
            variant="primary"
          />
        </div>
      )}
    </section>
  );
}
