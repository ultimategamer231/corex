import { formatDateTime } from "@corex/core/dates";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, Pagination, pageFrom } from "@corex/ui/components/pagination";
import { TabLinks } from "@corex/ui/components/tab-links";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { Info, Printer, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type * as React from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { depositStatus, phoneText } from "@/lib/booking";
import { depositsWaiting } from "@/lib/bookings";
import { appointmentStatus, majorText } from "@/lib/clinic";
import { DEPOSIT_TABS, type DepositRow, type DepositTab, loadDeposits } from "@/lib/deposits";
import { getSettings } from "@/lib/org";
import { methodLabel } from "@/lib/refunds";
import { ADMIN, BILL_VIEW, BILLING } from "@/lib/roles";
import { memberHas, requireRoles, type Session } from "@/lib/session";
import { confirmDeposit, depositNotFound, returnDeposit } from "./actions";

export const metadata: Metadata = { title: "Deposits" };

type Props = { searchParams: Promise<{ tab?: string; open?: string; page?: string }> };

const EMPTY: Record<DepositTab, string> = {
  waiting: "No deposit waits for a check.",
  confirmed: "No deposit was received yet.",
  not_found: "Every deposit was found.",
};

/** Money patients send before the visit: the cashier looks for each one (CLN-31). */
export default async function DepositsPage({ searchParams }: Props) {
  const session = await requireRoles(BILL_VIEW);
  const { timezone } = await getSettings();
  const params = await searchParams;
  const tab =
    (Object.keys(DEPOSIT_TABS) as DepositTab[]).find((t) => t === params.tab) ?? "waiting";
  const page = pageFrom(params.page);
  const [{ list, count }, waiting] = await Promise.all([
    loadDeposits(session.supabase, tab, (page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    depositsWaiting(),
  ]);
  const open = list.find((d) => d.id === params.open) ?? list[0];
  const href = (values: Record<string, string>) =>
    `/deposits?${new URLSearchParams({ ...(tab === "waiting" ? {} : { tab }), ...values })}`;
  return (
    <>
      <PageHeader title="Deposits" description="Money patients paid before there was a bill." />
      <AutoRefresh />
      <TabLinks
        label="Deposits"
        className="mb-6"
        tabs={(Object.keys(DEPOSIT_TABS) as DepositTab[]).map((t) => ({
          href: t === "waiting" ? "/deposits" : `/deposits?tab=${t}`,
          label: t === "waiting" && waiting ? `To check (${waiting})` : DEPOSIT_TABS[t],
          active: t === tab,
        }))}
      />
      {open ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,1fr)]">
          <div className="flex min-w-0 flex-col gap-5">
            <TableScroll label={DEPOSIT_TABS[tab]}>
              <Table>
                <thead>
                  <tr>
                    <Th>Patient</Th>
                    <Th>Reference</Th>
                    <Th className="hidden md:table-cell">Sent</Th>
                    <Th className="text-right">Amount</Th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((d) => (
                    <tr key={d.id} className={cn(d.id === open.id && "bg-tint")}>
                      <Td>
                        <Link
                          className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                          href={`${href({ ...(page > 1 ? { page: String(page) } : {}), open: d.id })}#deposit`}
                          aria-current={d.id === open.id ? "true" : undefined}
                        >
                          {d.name}
                        </Link>
                        <p className="text-sm text-muted">{d.who}</p>
                      </Td>
                      <Td className="break-words">{d.reference ?? methodLabel(d.method)}</Td>
                      <Td className="hidden whitespace-nowrap md:table-cell">
                        {formatDateTime(d.created_at, timezone)}
                      </Td>
                      <Td className="text-right whitespace-nowrap">
                        <p className="font-bold">{money(d.amount_minor, d.currency)}</p>
                        {tab === "confirmed" ? (
                          <p className="text-sm text-muted">{leftText(d)}</p>
                        ) : null}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </TableScroll>
            <Pagination page={page} total={count} hrefFor={(n) => href({ page: String(n) })} />
            <p className="flex gap-3 rounded-xl bg-surface-muted p-4 text-[15px] text-ink-soft">
              <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
              Look for the reference on the center&apos;s own mobile money phone, not on the
              patient&apos;s. Each reference counts once.
            </p>
          </div>
          <Detail deposit={open} session={session} timezone={timezone} />
        </div>
      ) : (
        <EmptyState icon={<Wallet />} title="Nothing here" description={EMPTY[tab]} />
      )}
    </>
  );
}

const leftText = (d: DepositRow) =>
  d.returned_at ? "Given back" : d.left ? `${money(d.left, d.currency)} left` : "Used";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <dt className="shrink-0 text-ink-soft">{label}</dt>
      <dd className="min-w-0 text-right font-semibold break-words">{children}</dd>
    </div>
  );
}

function Detail({
  deposit: d,
  session: { member },
  timezone,
}: {
  deposit: DepositRow;
  session: Session;
  timezone: string;
}) {
  const s = depositStatus(d.status);
  const appointment = d.bookings?.appointments;
  const waiting = d.status === "waiting";
  const cashier = memberHas(member, BILLING);
  const link =
    "-my-2.5 py-2.5 inline-flex min-h-11 min-w-11 items-center justify-end text-primary underline";
  return (
    <section
      id="deposit"
      aria-labelledby="deposit-title"
      className="flex scroll-mt-24 flex-col gap-4 rounded-xl border border-border bg-background p-5 sm:p-6"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="deposit-title" className="font-display text-xl font-bold">
            {d.name}
          </h2>
          <p className="text-[15px] text-muted">{d.who}</p>
        </div>
        <Badge variant={s.variant}>{s.label}</Badge>
      </div>
      <p className="font-display text-4xl font-extrabold">{money(d.amount_minor, d.currency)}</p>
      <dl className="flex flex-col divide-y divide-border">
        {d.admission_id ? <Fact label="Number">{d.number}</Fact> : null}
        {d.admission_id ? <Fact label="For">A stay in a ward</Fact> : null}
        {d.reference || !d.admission_id ? (
          <Fact label="Reference">{d.reference ?? "-"}</Fact>
        ) : null}
        <Fact label={d.admission_id ? "Paid by" : "Sent by"}>{methodLabel(d.method)}</Fact>
        <Fact label={d.admission_id ? "Received" : "Sent"}>
          {formatDateTime(d.created_at, timezone)}
        </Fact>
        {d.bookings ? <Fact label="Phone">{phoneText(d.bookings.phone)}</Fact> : null}
        {appointment ? (
          <Fact label="Appointment">
            {/* The cashier sees the time; only the front desk and the Admin open the calendar. */}
            {formatDateTime(appointment.starts_at, timezone)}
            {appointment.status === "booked" ? null : (
              <span className="block font-normal text-muted">
                {appointmentStatus(appointment.status).label}
              </span>
            )}
          </Fact>
        ) : null}
        {d.patients ? (
          <Fact label="Patient record">
            <Link className={link} href={`/patients/${d.patients.id}`}>
              {d.patients.patient_number}
            </Link>
          </Fact>
        ) : (
          <Fact label="Patient record">Reception has not checked who it is yet</Fact>
        )}
        {d.checked_at && !d.admission_id ? (
          <Fact label="Checked">{formatDateTime(d.checked_at, timezone)}</Fact>
        ) : null}
        {d.check_note ? <Fact label="Note">{d.check_note}</Fact> : null}
        {d.status === "confirmed" ? <Fact label="Now">{leftText(d)}</Fact> : null}
        {d.returned_at ? (
          <>
            <Fact label="Given back">
              {money(d.returned_minor, d.currency)}, {formatDateTime(d.returned_at, timezone)}
            </Fact>
            <Fact label="Why">{d.return_reason}</Fact>
          </>
        ) : null}
      </dl>
      {d.admission_id && cashier ? (
        <a
          className={cn(buttonVariants({ variant: "secondary" }), "self-start")}
          href={`/deposits/${d.id}/slip`}
          target="_blank"
          rel="noreferrer"
        >
          <Printer aria-hidden="true" />
          Print the receipt
          <span className="sr-only"> (opens a new tab)</span>
        </a>
      ) : null}
      {waiting && cashier ? (
        <div className="flex flex-col gap-4">
          <ActionForm
            key={d.id}
            action={confirmDeposit}
            resetOnSuccess={false}
            aria-label="Check the deposit"
          >
            <input type="hidden" name="id" value={d.id} />
            <input type="hidden" name="currency" value={d.currency} />
            <FormField
              name="amount"
              label={`Amount you see (${d.currency})`}
              hint="Change it when the patient sent more or less."
              required
            >
              <Input
                inputMode="decimal"
                autoComplete="off"
                defaultValue={majorText(d.amount_minor)}
              />
            </FormField>
            <SubmitButton variant="accent">The money is there</SubmitButton>
          </ActionForm>
          <ConfirmAction
            action={depositNotFound}
            fields={{ id: d.id }}
            triggerLabel="The money is not there"
            triggerSize="md"
            title="Mark as not found?"
            description="The appointment stays. The patient sees it on their phone and can type another reference."
            confirmLabel="Not found"
            reasonLabel="Note for the center"
            reasonRequired={false}
          />
        </div>
      ) : waiting ? (
        <p className="text-[15px] text-muted">Waiting for the cashier.</p>
      ) : d.left > 0 ? (
        !memberHas(member, ADMIN) ? (
          <p className="text-[15px] text-muted">
            It comes off the patient&apos;s next bill. Only the Admin can give it back.
          </p>
        ) : d.checked_by === member.userId ? (
          <p className="rounded-lg bg-warning-subtle px-4 py-3 text-[15px] font-semibold text-warning">
            You took this deposit in, so another Admin has to give it back.
          </p>
        ) : (
          <ConfirmAction
            action={returnDeposit}
            fields={{ id: d.id, currency: d.currency }}
            triggerLabel={`Give ${money(d.left, d.currency)} back`}
            triggerSize="md"
            title={`Give ${money(d.left, d.currency)} back?`}
            description="For a visit that will not happen. Both names stay on the record."
            confirmLabel="Give it back"
            reasonLabel="Reason"
          />
        )
      ) : null}
    </section>
  );
}
