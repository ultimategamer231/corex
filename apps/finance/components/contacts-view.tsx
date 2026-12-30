import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import Link from "next/link";
import type * as React from "react";
import type { ContactKind } from "@/lib/contacts";
import type { Show } from "@/lib/show";
import { words } from "@/words";
import { Card } from "./card";
import { Filters } from "./filters";
import { State } from "./state";
import { Table, TableScroll, Td, Th } from "./table";

const W = words.contacts;
const SHOW = { customer: W.kinds.customer, vendor: W.kinds.vendor, hidden: W.notUsed };
export type ShownKind = keyof typeof SHOW;
export const kindFrom = (value: string | undefined) =>
  (Object.keys(SHOW) as ShownKind[]).find((k) => k === value);

export function ContactFilters({
  name,
  kind,
  hidden = false,
}: {
  name: string;
  kind: ShownKind | undefined;
  /** Whether those not used any more can be shown. */
  hidden?: boolean;
}) {
  return (
    <Filters label={W.filter}>
      <div className="flex w-60 max-w-full flex-col gap-1.5">
        <Label htmlFor="name">{W.search}</Label>
        <Input id="name" name="name" type="search" defaultValue={name} maxLength={80} />
      </div>
      <div className="flex w-48 flex-col gap-1.5">
        <Label htmlFor="kind">{W.kind}</Label>
        <Select id="kind" name="kind" defaultValue={kind ?? ""}>
          <option value="">{W.everybody}</option>
          {Object.entries(SHOW)
            .filter(([value]) => hidden || value !== "hidden")
            .map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
        </Select>
      </div>
    </Filters>
  );
}

/** What is open for each customer or supplier, by currency. */
export type OpenBy = ReadonlyMap<string, ReadonlyMap<string, { minor: number; count: number }>>;
export type ContactRow = {
  id: string;
  name: string;
  type: ContactKind;
  phone: string | null;
  email: string | null;
  active?: boolean;
};

/** Customers and suppliers; for the office with what is open: as a customer and as a supplier. */
export function ContactTable({
  list,
  sides,
  show,
  foot,
}: {
  list: ContactRow[];
  sides: readonly OpenBy[];
  show: Show;
  foot?: React.ReactNode;
}) {
  return (
    <TableScroll label={W.title} foot={foot}>
      <Table>
        <thead>
          <tr>
            <Th>{W.name}</Th>
            <Th className="@max-2xl:hidden">{W.kind}</Th>
            <Th className="@max-xl:hidden">{W.contact}</Th>
            {sides.length > 0 ? <Th numeric>{W.owesYou}</Th> : null}
            {sides.length > 0 ? <Th numeric>{W.youOwe}</Th> : null}
          </tr>
        </thead>
        <tbody>
          {list.map((c) => (
            <tr key={c.id}>
              <Td className="py-1">
                <Link
                  href={`/counterparties/${c.id}`}
                  className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline"
                >
                  {c.name}
                </Link>
                {c.active !== false ? null : (
                  <State look="quiet" className="ml-2">
                    {W.hidden}
                  </State>
                )}
              </Td>
              <Td className="@max-2xl:hidden">{W.kinds[c.type]}</Td>
              <Td className="text-ink-soft @max-xl:hidden">
                {[c.phone, c.email].filter(Boolean).join(", ")}
              </Td>
              {sides.map((open, i) => (
                <Td key={i} numeric>
                  {[...(open.get(c.id) ?? [])].map(([currency, { minor }]) => (
                    <span key={currency} className="block">
                      {show.money(minor, currency)}
                    </span>
                  ))}
                </Td>
              ))}
            </tr>
          ))}
        </tbody>
      </Table>
    </TableScroll>
  );
}

/** What is open, and how to reach them. */
export function ContactCard({
  customer,
  owes,
  facts,
  show,
}: {
  customer: boolean;
  owes: { currency: string; minor: number; count: number }[];
  facts: [label: string, value: React.ReactNode][];
  show: Show;
}) {
  return (
    <Card>
      {owes.length > 0 ? (
        <div className="flex flex-wrap gap-x-10 gap-y-3 border-b border-border px-4 py-4 sm:px-6">
          {owes.map(({ currency, minor, count }) => (
            <p key={currency}>
              <span className="block text-sm text-muted">{customer ? W.owesYou : W.youOwe}</span>
              <span className="block font-display text-[26px] leading-tight font-bold tabular-nums">
                {show.money(minor, currency)}
              </span>
              <span className="text-sm text-muted">
                {(customer ? W.openInvoices : W.openBills)(count)}
              </span>
            </p>
          ))}
        </div>
      ) : null}
      <dl className="grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-[10rem_1fr] sm:px-6">
        {facts
          .filter(([label, value]) => Boolean(value) || label === W.phone || label === W.email)
          .map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted max-sm:-mb-2.5 max-sm:text-sm">{label}</dt>
              <dd className="min-w-0 break-words whitespace-pre-line">{value ?? W.empty}</dd>
            </div>
          ))}
      </dl>
    </Card>
  );
}
