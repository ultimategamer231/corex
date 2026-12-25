"use client";

import { money } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Banknote, LogOut, Printer } from "lucide-react";
import Link from "next/link";
import { z } from "zod";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Back, Facts } from "@/components/bits";
import { CountForm } from "@/components/count-form";
import { PayForm } from "@/components/pay-form";
import { clockTime } from "@/lib/board";
import { readNotes } from "@/lib/cash";
import { fullDay, shortDay } from "@/lib/days";
import { amountField, optionalText } from "@corex/product/fields";
import { balanceWords, methodName, METHODS, rateWords } from "@/lib/money";
import { lateFee, mustPay } from "@/lib/offline/state";
import { keyOf } from "@/lib/schemas";
import { Refused, useDesk, useWorkForm } from "./context";
import { TWO, stayId, receiptPage, GONE, findBill, BillTable, NotHere } from "./parts";

const paySchema = z
  .object({
    method: z.enum(keyOf(METHODS)),
    currency: z.enum(["USD", "LRD"]),
    amount: amountField("Enter the amount"),
    reference: optionalText,
  })
  .refine((d) => d.method === "cash" || d.reference, {
    path: ["reference"],
    message: "Enter the number of the message",
  });

export function OfflinePay({ id, leaving: back }: { id: string; leaving: string | null }) {
  const { desk, work, go } = useDesk();
  const bill = findBill(desk.bills, id);
  const stay = desk.stays.find((s) => s.booking === bill?.booking);
  const pay = useWorkForm(
    paySchema,
    (d, now, receipt) => {
      const mine = now?.stays.find((s) => s.booking === bill?.booking);
      if (!mine || !now) throw new Refused(GONE);
      const { currency, rate } = now.copy;
      if (d.currency !== currency && !rate) throw new Refused("There is no rate of the day here.");
      const used = work.some((w) => w.kind === "payment" && w.data.reference === d.reference);
      if (d.reference && used) throw new Refused("This number was already used.", "reference");
      return [
        {
          kind: "payment",
          data: {
            booking: mine.booking,
            stay: stayId(mine),
            receipt: receipt(),
            method: d.method,
            currency: d.currency,
            amount: d.amount,
            reference: d.method === "cash" ? null : d.reference,
            rate: d.currency === currency ? null : rate,
          },
        },
      ];
    },
    (made) => go(`${receiptPage(made)}${back ? `?leaving=${back}` : ""}`),
  );
  if (!bill || !stay) return <NotHere />;
  return (
    <>
      <Back href={back ? `/check-out/${back}` : `/bookings/${bill.booking}`}>
        {back ? "Check-out" : "Bill"}
      </Back>
      <PageHeader title="Take a payment" description={stay.guest} />
      <PayForm
        offline
        action={pay}
        bill={bill.id}
        guest={stay.guest}
        currency={bill.currency}
        balance={bill.balance}
        coming={bill.coming}
        rate={desk.copy.rate}
      />
    </>
  );
}

/** The receipt on the screen, and on paper with the button. */
export function OfflineReceipt({
  receipt,
  leaving: back,
}: {
  receipt: string;
  leaving: string | null;
}) {
  const { desk } = useDesk();
  const { copy } = desk;
  const bill = [...desk.bills.values()].find((b) => b.payments.some((p) => p.receipt === receipt));
  const p = bill?.payments.find((x) => x.receipt === receipt);
  if (!bill || !p) return <NotHere />;
  const stay = desk.stays.find((s) => s.booking === bill.booking);
  const left = balanceWords(bill.balance);
  const room = copy.rooms.find((r) => r.id === stay?.room);
  return (
    <div className="mx-auto max-w-lg">
      <div className="print:hidden">
        <Back href={`/bookings/${bill.booking}`}>Bill</Back>
      </div>
      <PageHeader title={`Receipt ${p.receipt}`} description={copy.org} />
      <div className="flex flex-col gap-6">
        <Panel id="receipt" title={money(p.amount, p.currency)} caption={methodName(p.method)}>
          <Facts
            rows={[
              ["Guest", stay?.guest ?? "-"],
              ...(room
                ? ([["Room", `${room.number}, ${room.type_name}`]] as [string, string][])
                : []),
              ["Time", `${shortDay(p.at.slice(0, 10))}, ${clockTime(p.at, copy.timezone)}`],
              ...(p.currency !== bill.currency && copy.rate
                ? ([
                    ["Rate", rateWords(copy.rate)],
                    ["Counts on the bill as", money(p.counts, bill.currency)],
                  ] as [string, string][])
                : []),
              [left.label, money(left.amount, bill.currency)],
            ]}
          />
        </Panel>
        <p className="text-sm text-ink-soft">
          D{copy.computer.number} is this computer. The number stays the same when the receipt
          reaches the system.
          {p.state === "to_check"
            ? " Mobile money and bank payments count when somebody has seen them in the account."
            : ""}
        </p>
        <div className="flex flex-wrap gap-2 print:hidden">
          {back ? (
            <Link href={`/check-out/${back}`} className={buttonVariants({ variant: "accent" })}>
              <LogOut aria-hidden="true" />
              Go on with the check-out
            </Link>
          ) : null}
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer aria-hidden="true" />
            Print
          </Button>
        </div>
      </div>
    </div>
  );
}

export function OfflineCheckOut({ id }: { id: string }) {
  const { desk, now, go } = useDesk();
  const { copy, today } = desk;
  const stay = desk.stays.find((s) => s.id === id && s.status === "in");
  const bill = stay && desk.bills.get(stay.booking);
  const mine = (d: typeof desk | null) => {
    const s = d?.stays.find((x) => x.id === id && x.status === "in");
    if (!d || !s) throw new Refused(GONE);
    return { d, s, b: d.bills.get(s.booking) };
  };
  const addLate = useWorkForm(
    z.object({}),
    (_, d) => {
      const { s } = mine(d);
      return [{ kind: "late", data: { booking: s.booking, stay: stayId(s) } }];
    },
    "It is on the bill.",
  );
  const checkOut = useWorkForm(
    z.object({ late_free: optionalText }),
    (form, state) => {
      const { d, s, b } = mine(state);
      if (lateFee(d.copy, s, b, d.now) && !form.late_free)
        throw new Refused("Write down why, or add it to the bill", "late_free");
      if (mustPay(b) > 0) throw new Refused("The bill is not paid. Take the payment first.");
      return [
        {
          kind: "check_out",
          data: { booking: s.booking, stay: stayId(s), late_reason: form.late_free },
        },
      ];
    },
    () => go("/rooms?saved=out"),
  );
  if (!stay || !bill) return <NotHere />;
  const c = bill.currency;
  const late = lateFee(copy, stay, bill, now);
  const open = mustPay(bill);
  const room = copy.rooms.find((r) => r.id === stay.room)?.number;
  const last = bill.open_rooms <= 1;
  return (
    <>
      <Back href={`/bookings/${stay.booking}`}>Bill</Back>
      <PageHeader
        title={`Check out ${stay.guest}`}
        description={`Room ${room}, ${fullDay(today)}, ${clockTime(now, copy.timezone)}`}
      />
      <div className={TWO}>
        <div className="flex min-w-0 flex-col gap-6">
          {late ? (
            <Panel id="late" title={late.what}>
              <div className="flex flex-col gap-3">
                <p className="text-[15px] text-ink-soft">
                  By the rules of the house this costs{" "}
                  <strong className="text-ink">{money(late.amount, c)}</strong>. Add it, or write
                  down below why it is free.
                </p>
                <ActionForm action={addLate}>
                  <SubmitButton variant="secondary" className="self-start">
                    Add {money(late.amount, c)} to the bill
                  </SubmitButton>
                </ActionForm>
              </div>
            </Panel>
          ) : null}
          {open > 0 ? (
            <Alert tone="warning" className="w-full">
              <span className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  <strong>{money(open, c)} is not paid.</strong> Take the payment first. Leaving
                  with an open bill needs the internet.
                </span>
                <Link
                  href={`/bills/${bill.id}/pay?leaving=${id}`}
                  className={buttonVariants({ variant: "accent" })}
                >
                  <Banknote aria-hidden="true" />
                  Take a payment
                </Link>
              </span>
            </Alert>
          ) : (
            <Panel id="out" title="Leaving">
              <ActionForm action={checkOut} aria-label="Check out" resetOnSuccess={false}>
                {!stay.day_use && stay.until > today ? (
                  <p className="text-[15px] text-ink-soft">
                    The guest leaves before {fullDay(stay.until)}. Nights that are not on the bill
                    yet are not paid.
                  </p>
                ) : null}
                {last ? null : (
                  <p className="text-[15px] text-ink-soft">
                    Other rooms of this booking stay. The bill is paid when the last one leaves.
                  </p>
                )}
                {last && bill.toCheck > 0 ? (
                  <p className="text-[15px] text-ink-soft">
                    {money(bill.toCheck, c)} came by mobile money or bank. The Manager looks for it
                    in the account when the internet is back.
                  </p>
                ) : null}
                {last && bill.balance < 0 ? (
                  <p className="text-[15px] font-semibold text-warning">
                    The guest has paid {money(-bill.balance, c)} too much. Giving money back needs
                    the internet.
                  </p>
                ) : null}
                {late ? (
                  <FormField name="late_free" label="Why is the late check-out free?">
                    <Input maxLength={300} autoComplete="off" />
                  </FormField>
                ) : null}
                <SubmitButton variant="accent" className="self-start">
                  <LogOut aria-hidden="true" />
                  Check out
                </SubmitButton>
              </ActionForm>
            </Panel>
          )}
        </div>
        <Panel id="bill" title="Bill">
          <BillTable bill={bill} />
        </Panel>
      </div>
    </>
  );
}

export function OfflineCount() {
  const { desk, go } = useDesk();
  const count = useWorkForm(
    z.record(z.string(), z.unknown()),
    (d, now) => {
      const notes = readNotes(d);
      if (!notes || !now) throw new Refused("Enter whole numbers only.");
      return [{ kind: "count", data: { day: now.today, notes } }];
    },
    () => go("/rooms?saved=count"),
  );
  return (
    <>
      <PageHeader title="Counting the cash" description={fullDay(desk.today)} />
      <CountForm action={count} days={[{ day: desk.today, label: fullDay(desk.today) }]} />
      <p className="mt-6 text-[15px] text-ink-soft">
        The Manager sees the difference and closes the day when the internet is back.
      </p>
    </>
  );
}
