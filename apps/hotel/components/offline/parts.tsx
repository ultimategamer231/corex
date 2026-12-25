"use client";

import { money } from "@corex/product/format";
import { buttonVariants } from "@corex/ui/components/button";
import { PageHeader } from "@corex/ui/components/page-header";
import Link from "next/link";
import { z } from "zod";
import { Cell, Head, HotelTable, Total } from "@/components/table";
import { shortDay } from "@/lib/days";
import { optionalText, requiredText } from "@corex/product/fields";
import { balanceWords, methodName } from "@/lib/money";
import { type DeskBill } from "@/lib/offline/state";
import type { CopyStay } from "@/lib/offline/types";
import { type NewWork, useWorkForm } from "./context";

export const TWO = "grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]";
export const LINK = "inline-flex min-h-11 items-center font-semibold text-primary hover:underline";
/** What the entry says about the stay: a guest from the door has no number yet. */
export const stayId = (s: CopyStay) => (s.local ? null : s.id);
export const receiptPage = (made: NewWork[]) => {
  const paid = made.find((w) => w.kind === "payment");
  return paid ? `/receipt/${paid.data.receipt}` : null;
};
export const walkInOf = (made: NewWork[]) =>
  made.find((w) => w.kind === "walk_in")?.data.booking ?? "";
export const GONE = "This has just changed on this computer. Look at the list again.";

export function useCleaning() {
  return {
    setState: useWorkForm(
      z.object({ id: z.uuid(), state: z.enum(["clean", "dirty", "cleaning"]) }),
      (d) => [{ kind: "clean", data: { room: d.id, state: d.state } }],
      "",
    ),
    report: useWorkForm(
      z
        .object({
          room: z.uuid().or(z.literal("")).optional(),
          place: optionalText,
          what: requiredText("what is wrong", 300),
        })
        .refine((d) => d.room || d.place, { path: ["place"], message: "Enter the place" }),
      (d) => [{ kind: "problem", data: { room: d.room || null, place: d.place, what: d.what } }],
      "Kept on this device. The front desk sees it when the internet is back.",
    ),
  };
}

export const dueNow = (bills: Map<string, DeskBill>) =>
  new Map(
    [...bills]
      .filter(([, b]) => b.balance > 0)
      .map(([id, b]) => [id, { minor: b.balance, currency: b.currency }]),
  );

export const findBill = (bills: Map<string, DeskBill>, id: string) =>
  bills.get(id) ?? [...bills.values()].find((b) => b.id === id);

export function BillTable({ bill }: { bill: DeskBill }) {
  const c = bill.currency;
  const left = balanceWords(bill.balance);
  return (
    <HotelTable label="Bill" bare>
      <Head columns={["What", { label: "Amount", right: true }]} />
      <tbody>
        {bill.lines.map((l) => (
          <tr key={l.id}>
            <Cell>
              {l.what}
              {l.night ? (
                <span className="block text-sm text-ink-soft">{shortDay(l.night)}</span>
              ) : null}
            </Cell>
            <Cell right>{money(l.amount, c)}</Cell>
          </tr>
        ))}
        {bill.payments
          .filter((p) => p.state === "counted" || p.state === "to_check")
          .map((p) => (
            <tr key={p.id}>
              <Cell>
                {methodName(p.method)},{" "}
                <Link href={`/receipt/${p.receipt}`} className={LINK}>
                  {p.receipt}
                </Link>
                {p.state === "to_check" ? (
                  <span className="block text-sm font-semibold text-warning">
                    {money(p.counts, c)} still to check
                  </span>
                ) : null}
              </Cell>
              <Cell right>{p.state === "counted" ? money(-p.counts, c) : "-"}</Cell>
            </tr>
          ))}
      </tbody>
      <Total cells={[left.label, money(left.amount, c)]} />
    </HotelTable>
  );
}

export function NotHere() {
  return (
    <div className="flex flex-col items-start gap-4">
      <PageHeader title="Not on this computer" description="This guest is not in today's list" />
      <p className="text-[15px] text-ink-soft">
        Without internet you see guests who are here, and who come today or tomorrow.
      </p>
      <Link href="/rooms" className={buttonVariants({ variant: "primary" })}>
        Room board
      </Link>
    </div>
  );
}

export function NeedsInternet({ home }: { home: string }) {
  return (
    <div className="flex flex-col items-start gap-4">
      <PageHeader title="This page needs the internet" />
      <p className="text-[15px] text-ink-soft">
        It opens again by itself when the connection is back.
      </p>
      <Link href={home} className={buttonVariants({ variant: "primary" })}>
        {home === "/clean" ? "Rooms to clean" : "Room board"}
      </Link>
    </div>
  );
}
