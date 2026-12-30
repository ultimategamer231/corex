import { WriteLink } from "@/components/reads";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import type { Metadata } from "next";
import Link from "next/link";
import { Filters } from "@/components/filters";
import { KeptNote } from "@/components/attention/kept";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { NothingYet } from "@/components/selling/list";
import { SellingTabs } from "@/components/selling/tabs";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { pageFrom, pageOf } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { MANAGER } from "@/lib/roles";
import { loadItems, loadTaxes, requireSalesReader } from "@/lib/selling";
import { memberHas } from "@/lib/session";
import { words } from "@/words";

const W = words.selling;
const I = W.items;
export const metadata: Metadata = { title: W.tab.items };
type Props = {
  searchParams: Promise<{ name?: string; page?: string; done?: string; kept?: string }>;
};

export default async function ItemsPage({ searchParams }: Props) {
  const { supabase, member } = await requireSalesReader();
  const office = memberHas(member, MANAGER);
  const [{ name = "", page: asked, done, kept }, all, taxes, show] = await Promise.all([
    searchParams,
    loadItems(supabase),
    loadTaxes(supabase),
    getShow(),
  ]);
  const wanted = name.trim().toLowerCase();
  const list = all.filter((i) =>
    [i.name, i.code ?? ""].some((text) => text.toLowerCase().includes(wanted)),
  );
  const page = pageFrom(asked);
  const add = office ? (
    <WriteLink className={buttonVariants({ variant: "accent" })} href="/invoices/items/new">
      {I.add}
    </WriteLink>
  ) : null;
  return (
    <>
      <PageHeader title={W.tab.items} actions={add} />
      <SellingTabs here="items" />
      <KeptNote fields={kept} />
      {done === "saved" && !kept ? (
        <Alert tone="success" className="mb-5">
          {I.saved}
        </Alert>
      ) : null}
      {all.length > 10 || wanted ? (
        <Filters label={W.filter}>
          <div className="flex w-60 max-w-full flex-col gap-1.5">
            <Label htmlFor="name">{I.search}</Label>
            <Input id="name" name="name" type="search" defaultValue={name} maxLength={80} />
          </div>
        </Filters>
      ) : null}
      {list.length === 0 ? (
        wanted ? (
          <NothingYet title={W.noneHere} about={W.noneHereAbout} />
        ) : (
          <NothingYet title={I.none} about={I.noneAbout}>
            {add}
          </NothingYet>
        )
      ) : (
        <TableScroll
          label={W.tab.items}
          foot={
            <Pages
              label={W.tab.items}
              page={page}
              total={list.length}
              hrefFor={pageHref("/invoices/items", { name: name || undefined })}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{I.name}</Th>
                <Th className="@max-2xl:hidden">{I.code}</Th>
                <Th className="@max-xl:hidden">{I.tax}</Th>
                <Th numeric>{I.price}</Th>
              </tr>
            </thead>
            <tbody>
              {pageOf(list, page).map((i) => (
                <tr key={i.id}>
                  <Td className="py-1">
                    {office ? (
                      <Link
                        href={`/invoices/items/${i.id}`}
                        className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline"
                      >
                        {i.name}
                      </Link>
                    ) : (
                      <span className="inline-flex min-h-11 items-center font-medium">
                        {i.name}
                      </span>
                    )}
                    {i.active ? null : (
                      <State look="quiet" className="ml-2">
                        {I.hidden}
                      </State>
                    )}
                  </Td>
                  <Td className="text-ink-soft @max-2xl:hidden">{i.code}</Td>
                  <Td className="@max-xl:hidden">{taxes.find((t) => t.id === i.tax_id)?.name}</Td>
                  <Td numeric className="whitespace-nowrap">
                    {show.money(i.price_minor, i.currency)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </>
  );
}
