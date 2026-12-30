import type * as React from "react";
import Link from "next/link";
import { Card } from "@/components/card";
import { Pages } from "@/components/pages";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { words } from "@/words";

const W = words.selling;

export type SaleRow = {
  id: string;
  href: string;
  name: string;
  customer: string;
  day: string;
  /** The day as one sentence, under the name on a phone. */
  dayShort: string;
  amounts: string[];
  state: { look: React.ComponentProps<typeof State>["look"]; label: string };
};

/** A list of invoices, quotes, credit notes or bills. On a phone the customer stands under the number. */
export function SalesList({
  label,
  first = W.number,
  who = W.customer,
  dayLabel,
  amountLabels,
  rows,
  pages,
}: {
  label: string;
  /** What the link of a row is. */
  first?: string;
  /** Whose documents they are. */
  who?: string;
  dayLabel: string;
  amountLabels: string[];
  rows: SaleRow[];
  pages: React.ComponentProps<typeof Pages>;
}) {
  return (
    <TableScroll label={label} foot={<Pages {...pages} />}>
      <Table>
        <thead>
          <tr>
            <Th>{first}</Th>
            <Th className="@max-2xl:hidden">{who}</Th>
            <Th className="@max-4xl:hidden">{dayLabel}</Th>
            {amountLabels.map((a, i) => (
              <Th
                key={a}
                numeric
                className={i < amountLabels.length - 1 ? "@max-2xl:hidden" : "@max-xl:pr-4"}
              >
                {a}
              </Th>
            ))}
            <Th className="@max-xl:hidden">{W.stateColumn}</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <Td className="py-1.5">
                <Link
                  href={r.href}
                  className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline"
                >
                  {r.name}
                </Link>
                <span className="block text-sm text-ink-soft @2xl:hidden">{r.customer}</span>
                <span className="block pb-1 text-sm text-muted lg:hidden">{r.dayShort}</span>
                <State look={r.state.look} className="mb-1.5 @xl:hidden">
                  {r.state.label}
                </State>
              </Td>
              <Td className="@max-2xl:hidden">{r.customer}</Td>
              <Td className="whitespace-nowrap @max-4xl:hidden">{r.day}</Td>
              {r.amounts.map((a, i) => (
                <Td
                  key={i}
                  numeric
                  className={i < r.amounts.length - 1 ? "@max-2xl:hidden" : "@max-xl:pr-4"}
                >
                  {a}
                </Td>
              ))}
              <Td className="@max-xl:hidden">
                <State look={r.state.look}>{r.state.label}</State>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </TableScroll>
  );
}

/** A list with nothing in it: what it is for, and how to start. */
export function NothingYet({
  title,
  about,
  children,
}: {
  title: string;
  about: string;
  children?: React.ReactNode;
}) {
  return (
    <Card className="items-start gap-4 p-6 sm:p-8">
      <div>
        <h2 className="font-display text-[19px] font-bold">{title}</h2>
        <p className="mt-1 max-w-xl text-muted">{about}</p>
      </div>
      {children}
    </Card>
  );
}
