import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@/components/page-head";
import { Filters } from "@/components/filters";
import { Pages } from "@/components/pages";
import { Select } from "@corex/ui/components/select";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { invoiceName } from "@/lib/invoice-name";
import { loadCounterparties } from "@/lib/finance";
import { todayIso } from "@corex/product/format";
import { INVOICE_STATUS, invoiceStatus } from "@corex/product/invoices";
import { getSettings } from "@/lib/org";
import { getShow } from "@/lib/business";
import { pageFrom } from "@/lib/pages";
import { openedAt, pageHref, readPage } from "@/lib/read-page";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Invoices" };

/** What people look for most, before the single states. */
const CHOICES = { open: "Not paid yet", overdue: "Late" };

type Props = { searchParams: Promise<{ status?: string; page?: string; at?: string }> };

export default async function InvoicesPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(MANAGER);
  const settings = await getSettings();
  const params = await searchParams;
  const status = [...Object.keys(CHOICES), ...Object.keys(INVOICE_STATUS)].find(
    (s) => s === params.status,
  );
  const at = openedAt(params.at);
  const show = await getShow();
  const today = todayIso(settings.timezone);
  const [{ list: invoices, total: count, page }, counterparties] = await Promise.all([
    readPage(pageFrom(params.page), (from, to) => {
      let query = supabase
        .from("sales_invoices")
        .select(
          "id, number, series, old_number, contact_id, currency, status, due_date, total_minor, paid_minor",
          {
            count: "exact",
          },
        );
      query = query.lte("created_at", at);
      if (status === "open" || status === "overdue")
        query = query.in("status", ["issued", "partially_paid"]);
      else if (status) query = query.eq("status", status);
      if (status === "overdue") query = query.lt("due_date", today);
      return query
        .order("number", { ascending: false, nullsFirst: true })
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to);
    }),
    loadCounterparties(supabase),
  ]);
  const names = new Map(counterparties.map((c) => [c.id, c.name]));
  const pages = {
    label: "Invoices",
    page,
    total: count,
    hrefFor: pageHref("/invoices", { status }, { at }),
  };
  return (
    <>
      <PageHeader
        title="Invoices"
        description="Sales invoices to your customers."
        actions={
          <Link className={buttonVariants({ variant: "accent" })} href="/invoices/new">
            New invoice
          </Link>
        }
      />
      <Filters label="Filter invoices">
        <div className="flex w-48 flex-col gap-1.5">
          <Label htmlFor="status">Status</Label>
          <Select id="status" name="status" defaultValue={status ?? ""}>
            <option value="">Any status</option>
            {Object.entries(CHOICES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
            {Object.entries(INVOICE_STATUS).map(([value, s]) => (
              <option key={value} value={value}>
                {s.label}
              </option>
            ))}
          </Select>
        </div>
      </Filters>
      {invoices.length === 0 ? (
        <EmptyState
          icon={<FileText />}
          title="No invoices"
          description="Create an invoice for a customer to start."
        />
      ) : (
        <>
          <CardList label="Invoices">
            {invoices.map((i) => {
              const total = Number(i.total_minor);
              const s = invoiceStatus(i.status);
              return (
                <CardListItem
                  key={i.id}
                  title={
                    <Link
                      className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline"
                      href={`/invoices/${i.id}`}
                    >
                      {i.number ? invoiceName(i) : "Draft"}
                    </Link>
                  }
                  badge={<Badge variant={s.variant}>{s.label}</Badge>}
                >
                  <span className="font-semibold text-ink">{names.get(i.contact_id)}</span>
                  {i.due_date ? <span>Due {show.day(i.due_date)}</span> : null}
                  <span>
                    {i.status === "void"
                      ? show.money(total, i.currency)
                      : `Balance ${show.money(total - Number(i.paid_minor), i.currency)}`}
                  </span>
                </CardListItem>
              );
            })}
          </CardList>
          <TableScroll label="Invoices" className="hidden md:block" foot={<Pages {...pages} />}>
            <Table>
              <thead>
                <tr>
                  <Th>Invoice</Th>
                  <Th>Customer</Th>
                  <Th>Due</Th>
                  <Th className="text-right">Total</Th>
                  <Th className="text-right">Balance</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((i) => {
                  const total = Number(i.total_minor);
                  const s = invoiceStatus(i.status);
                  return (
                    <tr key={i.id}>
                      <Td>
                        <Link
                          className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline"
                          href={`/invoices/${i.id}`}
                        >
                          {i.number ? invoiceName(i) : "Draft"}
                        </Link>
                      </Td>
                      <Td>{names.get(i.contact_id)}</Td>
                      <Td className="whitespace-nowrap">
                        {i.due_date ? show.day(i.due_date) : "-"}
                      </Td>
                      <Td className="text-right whitespace-nowrap">
                        {show.money(total, i.currency)}
                      </Td>
                      <Td className="text-right whitespace-nowrap">
                        {i.status === "void"
                          ? "-"
                          : show.money(total - Number(i.paid_minor), i.currency)}
                      </Td>
                      <Td>
                        <Badge variant={s.variant}>{s.label}</Badge>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </TableScroll>
          <Pages className="border-t-0 md:hidden" {...pages} />
        </>
      )}
    </>
  );
}
