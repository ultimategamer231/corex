"use client";

import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import { useEffect, useMemo, useState } from "react";
import { CardHead } from "@/components/card";
import { Table, TableScroll, Td, Th } from "@/components/table";
import type { Basis, Month, Overview } from "@/lib/books/copy";
import { readMonths, readOverview } from "@/lib/books/device";
import { monthsToRead, profit } from "@/lib/books/profit";
import { waitingEntries } from "@/lib/books/waiting";
import type { Lists } from "@/lib/books/lists";
import { showFor } from "@/lib/show";
import { words } from "@/words";
import type { Desk } from "./desk";

const W = words.device.profit;

/** Profit and loss from the copy on this device, with what still waits here (FIN-39). */
export function DeviceProfit({ desk, lists }: { desk: Desk; lists: Lists }) {
  const { waiting, me, today: day } = desk;
  const [book, setBook] = useState<Overview | null>(null);
  useEffect(() => {
    let old = false;
    void readOverview(me.id).then((read) => {
      if (!old) setBook(read);
    });
    return () => {
      old = true;
    };
  }, [me.id, desk.file?.heard]);
  if (!book) return null;
  return <Profit book={book} waiting={waiting} lists={lists} user={me.id} today={day()} />;
}

function Profit({
  book,
  waiting,
  lists,
  user,
  today,
}: {
  book: Overview;
  waiting: Desk["waiting"];
  lists: Lists;
  user: string;
  today: string;
}) {
  const show = useMemo(() => showFor(lists.country), [lists.country]);
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [basis, setBasis] = useState<Basis>("billed");
  const [months, setMonths] = useState<ReadonlyMap<string, Month>>(new Map());
  const names = monthsToRead(book, from, to);
  const wanted = names.join(" ");
  const { last } = book;
  useEffect(() => {
    let old = false;
    void readMonths(user, wanted ? wanted.split(" ") : []).then((read) => {
      if (!old) setMonths(read);
    });
    return () => {
      old = true;
    };
  }, [wanted, last, user]);

  const ready = names.every((name) => months.has(name));
  const rows = ready
    ? profit(book, months, from, to, basis, waitingEntries(waiting, lists)).filter(
        (r) => r.amount !== 0,
      )
    : [];
  const sum = (type: "income" | "cost") =>
    rows.reduce((all, r) => (r.type === type ? all + r.amount : all), 0);
  const result = sum("income") - sum("cost");
  const money = (minor: number) => show.money(minor, book.currency);
  return (
    <TableScroll
      label={W.title}
      head={
        <>
          <CardHead id="device-profit" title={W.title} />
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
