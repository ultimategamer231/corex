"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@corex/ui/components/dropdown-menu";
import { cn } from "@corex/ui/lib/utils";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Banknote,
  Boxes,
  Clock,
  FilePen,
  FileText,
  HandCoins,
  Plus,
  ReceiptText,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import type { rightsIn } from "@/lib/shell";
import { words } from "@/words";

const W = words.menu;
type Rights = ReturnType<typeof rightsIn>;
export const THINGS: {
  href: string;
  label: string;
  icon: React.ReactNode;
  office?: boolean;
  right?: keyof Rights;
}[] = [
  { href: "/invoices/new", label: W.adding.invoice, icon: <FileText />, right: "sell" },
  { href: "/invoices/quotes/new", label: W.adding.quote, icon: <FilePen />, right: "sell" },
  { href: "/invoices/pay", label: W.adding.payment, icon: <Banknote />, right: "sell" },
  { href: "/bills/new", label: W.adding.bill, icon: <ReceiptText />, right: "buy" },
  { href: "/transactions/new?type=income", label: W.adding.income, icon: <ArrowDownToLine /> },
  { href: "/transactions/new?type=expense", label: W.adding.expense, icon: <ArrowUpFromLine /> },
  {
    href: "/transactions/new?type=transfer",
    label: W.adding.transfer,
    icon: <ArrowLeftRight />,
    office: true,
  },
  { href: "/transactions/new?type=give", label: W.adding.give, icon: <HandCoins />, office: true },
  { href: "/stock/counts/new", label: W.adding.stockCount, icon: <Boxes />, right: "stock" },
  { href: "/hours/new", label: W.adding.hours, icon: <Clock />, right: "hours" },
  { href: "/counterparties/new", label: W.adding.contact, icon: <UserPlus /> },
];

/** "New": everything a person can add, from any page. */
export function Add({
  office,
  may,
  folded = false,
  bar = false,
}: {
  office: boolean;
  may: Rights;
  folded?: boolean;
  bar?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={folded ? W.add : undefined}
        className={
          bar
            ? "flex min-h-[52px] w-full flex-col items-center justify-center gap-[3px] text-xs font-semibold text-muted"
            : "shadow-button inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-primary text-base font-semibold text-primary-foreground transition-[background-color,transform] duration-150 hover:bg-primary-dark active:scale-[0.98]"
        }
      >
        {bar ? (
          <>
            <span className="grid h-8 w-11 place-items-center rounded-md bg-primary text-primary-foreground">
              <Plus className="size-[22px]" aria-hidden="true" />
            </span>
            {W.addShort}
          </>
        ) : (
          <>
            <Plus className="size-[21px]" aria-hidden="true" />
            <span className={cn(folded && "sr-only")}>{W.add}</span>
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={bar ? "top" : "bottom"}
        align={bar ? "center" : "start"}
        aria-label={W.addWhat}
        className="w-[min(17rem,calc(100vw-1.5rem))]"
      >
        {THINGS.filter((t) => (office || !t.office) && (!t.right || may[t.right])).map((thing) => (
          <DropdownMenuItem key={thing.href} asChild className="[&_svg]:text-primary">
            <Link href={thing.href}>
              <span aria-hidden="true">{thing.icon}</span>
              {thing.label}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
