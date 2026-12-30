import { WriteLink } from "@/components/reads";
import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { Filters } from "@/components/filters";
import { PageHeader } from "@/components/page-head";
import { NothingYet, SalesList } from "@/components/selling/list";
import { SellingTabs } from "@/components/selling/tabs";
import { getShow } from "@/lib/business";
import { invoiceName } from "@/lib/invoice-name";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { openedAt, pageHref, readPage } from "@/lib/read-page";
import { invoiceState, requireSalesReader } from "@/lib/selling";
import { words } from "@/words";

const W = words.selling;
export const metadata: Metadata = { title: W.title };

/** What people look for most stands first; then the single states. */
const { late: _late, ...states } = W.state;
const CHOICES: Record<string, string> = { ...W.choices, ...states };
delete CHOICES.issued;

type Props = { searchParams: Promise<{ status?: string; page?: string; at?: string }> };

export default async function InvoicesPage({ searchParams }: Props) {
  const { supabase } = await requireSalesReader();
  const [params, settings, show] = await Promise.all([searchParams, getSettings(), getShow()]);
  const status = params.status && params.status in CHOICES ? params.status : undefined;
  const at = openedAt(params.at);
  const today = todayIso(settings.timezone);
  const said =
    status === "said"
      ? await supabase
          .from("paid_messages")
          .select("invoice_id")
          .is("done_at", null)
          .order("created_at")
          .limit(200)
          .then(rows)
      : [];
  const { list, total, page } = await readPage(pageFrom(params.page), (from, to) => {
    let query = supabase
      .from("sales_invoices")
      .select(
        "id, number, prefix, series, old_number, currency, status, due_date, total_minor, paid_minor, credited_minor, counterparties(name)",
        { count: "exact" },
      )
      .lte("created_at", at);
    if (status === "open" || status === "overdue")
      query = query.in("status", ["issued", "partially_paid"]);
    else if (status === "said")
      query = query.in(
        "id",
        said.map((m) => m.invoice_id),
      );
    else if (status) query = query.eq("status", status);
    if (status === "overdue") query = query.lt("due_date", today);
    return query
      .order("number", { ascending: false, nullsFirst: true })
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to);
  });
  const newOne = (
    <WriteLink className={buttonVariants({ variant: "accent" })} href="/invoices/new">
      {W.newInvoice}
    </WriteLink>
  );
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about}
        actions={
          <>
            {newOne}
            <WriteLink className={buttonVariants({ variant: "secondary" })} href="/invoices/pay">
              {W.receive}
            </WriteLink>
          </>
        }
      />
      <SellingTabs here="invoices" />
      {total > 0 || status ? (
        <Filters label={W.filter}>
          <div className="flex w-52 flex-col gap-1.5">
            <Label htmlFor="status">{W.show}</Label>
            <Select id="status" name="status" defaultValue={status ?? ""}>
              <option value="">{W.everything}</option>
              {Object.entries(CHOICES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
        </Filters>
      ) : null}
      {list.length === 0 ? (
        status ? (
          <NothingYet title={W.noneHere} about={W.noneHereAbout} />
        ) : (
          <NothingYet title={W.none} about={W.noneAbout}>
            {newOne}
          </NothingYet>
        )
      ) : (
        <SalesList
          label={W.title}
          dayLabel={W.due}
          amountLabels={[W.total, W.open]}
          pages={{
            label: W.title,
            page,
            total,
            hrefFor: pageHref("/invoices", { status }, { at }),
          }}
          rows={list.map((i) => {
            const waits = i.status === "issued" || i.status === "partially_paid";
            const open = waits ? i.total_minor - i.paid_minor - i.credited_minor : 0;
            const due = i.due_date ? show.day(i.due_date) : "";
            return {
              id: i.id,
              href: `/invoices/${i.id}`,
              name: i.number || i.old_number ? invoiceName(i) : W.noNumber,
              customer: i.counterparties?.name ?? "",
              day: due,
              dayShort: waits && due ? W.dueOn(due) : show.money(i.total_minor, i.currency),
              amounts: [
                show.money(i.total_minor, i.currency),
                waits || i.status === "draft"
                  ? show.money(i.status === "draft" ? i.total_minor : open, i.currency)
                  : "",
              ],
              state: invoiceState(i.status, waits && i.due_date !== null && i.due_date < today),
            };
          })}
        />
      )}
    </>
  );
}
