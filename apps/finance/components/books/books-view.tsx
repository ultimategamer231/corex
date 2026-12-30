"use client";

import { useOffline } from "@corex/core/offline/react";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardHead } from "@/components/card";
import { Working } from "@/components/spinner";
import { Table, TableScroll, Td, Th } from "@/components/table";
import type { Basis, Month, Overview } from "@/lib/books/copy";
import { BOOKS_CHANGED, type Device, getNews, readDevice } from "@/lib/books/device";
import { monthsToRead, profit } from "@/lib/books/profit";
import { readMonths, readOverview } from "@/lib/books/store";
import { type Waiting, waitingWork } from "@/lib/books/waiting";
import { invoiceName } from "@/lib/invoice-name";
import { type Show, showFor } from "@/lib/show";
import { words } from "@/words";
import { ExpenseForm, InvoiceForm } from "./forms";

const W = words.device;
const dayIn = (timezone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());

type Loaded = { device: Device; book: Overview };

/** The books on this device: the same with and without internet. */
export function BooksView({ userId }: { userId: string }) {
  const { items } = useOffline();
  const [data, setData] = useState<Loaded | null>(null);
  const load = useCallback(async () => {
    const [device, book] = await Promise.all([readDevice(), readOverview()]);
    if (device && book) setData({ device, book });
  }, []);
  useEffect(() => {
    const read = () => void load().catch(() => undefined);
    read();
    window.addEventListener(BOOKS_CHANGED, read);
    return () => window.removeEventListener(BOOKS_CHANGED, read);
  }, [load]);
  // `items`: work that arrived is in the books now.
  useEffect(() => {
    if (navigator.onLine) void getNews(userId).catch(() => undefined);
  }, [userId, items.length]);

  if (!data)
    return (
      <Card className="flex-row items-center gap-2 p-6 text-muted">
        <Working>{W.copying}</Working>
      </Card>
    );
  return <Inside {...data} waiting={waitingWork(items, data.device.lists.sales)} />;
}

function Inside({ device, book, waiting }: Loaded & { waiting: Waiting[] }) {
  const { lists } = device;
  const show = useMemo(() => showFor(lists.country), [lists.country]);
  const today = dayIn(lists.timezone);
  const when = new Intl.DateTimeFormat("en-GB", {
    timeZone: lists.timezone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(device.heard));
  return (
    <div className="flex flex-col gap-5">
      <p className="text-[15px] text-muted">{W.copied(when)}</p>
      {waiting.length > 0 ? (
        <Card aria-labelledby="waiting-work">
          <CardHead id="waiting-work" title={W.waiting} line />
          <ul className="flex flex-col divide-y divide-border px-4 sm:px-6">
            {waiting.map(({ id, work, total }) => {
              const amount = show.money(total, book.currency);
              return (
                <li key={id} className="py-3">
                  {work.kind === "invoice"
                    ? W.waitingInvoice(
                        invoiceName({ series: device.series, number: work.data.number }),
                        amount,
                      )
                    : W.waitingExpense(amount)}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}
      <Profit book={book} waiting={waiting} show={show} today={today} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <ExpenseForm device={device} currency={book.currency} show={show} today={today} />
        <InvoiceForm device={device} currency={book.currency} show={show} today={today} />
      </div>
    </div>
  );
}

function Profit({
  book,
  waiting,
  show,
  today,
}: {
  book: Overview;
  waiting: Waiting[];
  show: Show;
  today: string;
}) {
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [basis, setBasis] = useState<Basis>("billed");
  const [months, setMonths] = useState<ReadonlyMap<string, Month>>(new Map());
  const names = monthsToRead(book, from, to);
  const wanted = names.join(" ");
  const { last } = book;
  useEffect(() => {
    let old = false;
    void readMonths(wanted ? wanted.split(" ") : []).then((read) => {
      if (!old) setMonths(read);
    });
    return () => {
      old = true;
    };
  }, [wanted, last]);

  const ready = names.every((name) => months.has(name));
  const rows = ready
    ? profit(
        book,
        months,
        from,
        to,
        basis,
        waiting.map((w) => w.entry),
      ).filter((r) => r.amount !== 0)
    : [];
  const sum = (type: "income" | "cost") =>
    rows.reduce((all, r) => (r.type === type ? all + r.amount : all), 0);
  const result = sum("income") - sum("cost");
  const money = (minor: number) => show.money(minor, book.currency);
  return (
    <TableScroll
      label={W.profit}
      head={
        <>
          <CardHead id="device-profit" title={W.profit} />
          <div className="flex flex-wrap gap-4 border-b border-border px-4 pb-4 sm:px-6">
            <div className="flex w-44 flex-col gap-1.5">
              <Label htmlFor="from">{W.from}</Label>
              <Input
                id="from"
                type="date"
                value={from}
                max={to}
                onChange={(e) => {
                  if (e.target.value) setFrom(e.target.value);
                }}
              />
            </div>
            <div className="flex w-44 flex-col gap-1.5">
              <Label htmlFor="to">{W.to}</Label>
              <Input
                id="to"
                type="date"
                value={to}
                min={from}
                onChange={(e) => {
                  if (e.target.value) setTo(e.target.value);
                }}
              />
            </div>
            <div className="flex w-64 flex-col gap-1.5">
              <Label htmlFor="basis">{W.basis}</Label>
              <Select id="basis" value={basis} onChange={(e) => setBasis(e.target.value as Basis)}>
                <option value="billed">{W.basisBilled}</option>
                <option value="paid">{W.basisPaid}</option>
              </Select>
            </div>
          </div>
        </>
      }
      foot={
        waiting.length > 0 ? (
          <p className="border-t border-border px-4 py-3 text-sm text-muted sm:px-6">
            {W.withWaiting}
          </p>
        ) : null
      }
    >
      {rows.length === 0 ? (
        <p className="p-6 text-muted">{W.nothing}</p>
      ) : (
        <Table aria-busy={!ready}>
          <thead>
            <tr>
              <Th>{W.account}</Th>
              <Th numeric>{W.amount}</Th>
            </tr>
          </thead>
          {(["income", "cost"] as const).map((type) => (
            <tbody key={type}>
              {rows
                .filter((r) => r.type === type)
                .map((r) => (
                  <tr key={r.account}>
                    <Td>{book.accounts[r.account]?.name}</Td>
                    <Td numeric>{money(r.amount)}</Td>
                  </tr>
                ))}
              <tr>
                <Td className="font-semibold">{type === "income" ? W.income : W.costs}</Td>
                <Td numeric className="font-semibold">
                  {money(sum(type))}
                </Td>
              </tr>
            </tbody>
          ))}
          <tfoot>
            <tr>
              <Td>{result < 0 ? W.loss : W.result}</Td>
              <Td numeric>{money(Math.abs(result))}</Td>
            </tr>
          </tfoot>
        </Table>
      )}
    </TableScroll>
  );
}
