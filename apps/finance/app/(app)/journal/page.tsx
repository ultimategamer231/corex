import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/card";
import { Filters } from "@/components/filters";
import { JournalTable } from "@/components/journal-table";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { TableScroll } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { journalPage } from "@/lib/journal";
import { pageFrom } from "@/lib/pages";
import { openedAt, pageHref } from "@/lib/read-page";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.books;
export const metadata: Metadata = { title: W.journal };

type Props = { searchParams: Promise<{ month?: string; page?: string; at?: string }> };

export default async function JournalPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(MANAGER);
  const [business, show, params] = await Promise.all([getBusiness(), getShow(), searchParams]);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month ?? "") ? params.month : undefined;
  const at = openedAt(params.at);
  const { entries, total, page } = await journalPage(supabase, {
    page: pageFrom(params.page),
    month,
    at,
  });
  return (
    <>
      <PageHeader
        title={W.journal}
        description={W.journalAbout}
        actions={
          <Link href="/journal/new" className={buttonVariants({ variant: "accent" })}>
            <Plus className="size-[18px]" aria-hidden="true" />
            {words.closing.hand.new}
          </Link>
        }
      />
      <Filters label={W.show}>
        <div className="flex w-52 flex-col gap-1.5">
          <Label htmlFor="month">{W.month}</Label>
          <Input id="month" name="month" type="month" defaultValue={month ?? ""} />
        </div>
      </Filters>
      {entries.length === 0 ? (
        <Card className="p-6 text-muted">{month ? W.journalNoneHere : W.journalNone}</Card>
      ) : (
        <TableScroll
          label={W.journal}
          foot={
            <Pages
              label={W.journal}
              page={page}
              total={total}
              hrefFor={pageHref("/journal", { month }, { at })}
            />
          }
        >
          <JournalTable entries={entries} currency={business.main_currency} show={show} year />
        </TableScroll>
      )}
    </>
  );
}
