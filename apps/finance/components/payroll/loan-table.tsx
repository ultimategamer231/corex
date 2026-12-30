import Link from "next/link";
import type * as React from "react";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.payroll;
export const LOAN_LOOK = { open: "waits", done: "done", void: "quiet" } as const;

export type LoanRow = {
  id: string;
  kind: string;
  given_on: string;
  currency: string;
  amount_minor: number;
  back_minor: number;
  monthly_minor: number;
  status: string;
  /** Whose it is, where that is not clear from the page. */
  name?: string;
};

/** Advances and loans with what is still open. */
export function LoanTable({
  label,
  loans,
  show,
  head,
  foot,
}: {
  label: string;
  loans: LoanRow[];
  show: Show;
  head?: React.ReactNode;
  foot?: React.ReactNode;
}) {
  return (
    <TableScroll label={label} head={head} foot={foot}>
      {loans.length === 0 ? (
        <p className="px-4 py-5 text-muted sm:px-6">{W.noAdvances}</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{loans[0]?.name === undefined ? W.given : W.employee}</Th>
              <Th className="@max-xl:hidden">{W.state}</Th>
              <Th numeric className="@max-2xl:hidden">
                {W.giveMonthly}
              </Th>
              <Th numeric className="@max-xl:hidden">
                {W.amount}
              </Th>
              <Th numeric>{W.advanceOpen}</Th>
            </tr>
          </thead>
          <tbody>
            {loans.map((l) => {
              const state = l.status as keyof typeof LOAN_LOOK;
              const kind = W.giveKindsShort[l.kind as keyof typeof W.giveKindsShort];
              const day = show.day(l.given_on);
              return (
                <tr key={l.id}>
                  <Td className="py-1">
                    <Link
                      href={`/payroll/advances/${l.id}`}
                      className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-[3px] hover:decoration-2"
                    >
                      {l.name ?? day}
                    </Link>
                    <span className="block text-sm text-muted">
                      {l.name === undefined ? kind : `${kind}, ${day}`}
                    </span>
                  </Td>
                  <Td className="@max-xl:hidden">
                    <State look={LOAN_LOOK[state]}>{W.advanceState[state]}</State>
                  </Td>
                  <Td numeric className="@max-2xl:hidden">
                    {show.money(l.monthly_minor, l.currency)}
                  </Td>
                  <Td numeric className="@max-xl:hidden">
                    {show.money(l.amount_minor, l.currency)}
                  </Td>
                  <Td numeric className="font-semibold">
                    {show.money(
                      state === "void" ? 0 : Number(l.amount_minor) - Number(l.back_minor),
                      l.currency,
                    )}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </TableScroll>
  );
}
