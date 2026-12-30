import { WriteLink } from "@/components/reads";
import { todayIso } from "@corex/product/format";
import { buttonVariants } from "@corex/ui/components/button";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { BuyingTabs } from "@/components/buying/tabs";
import { Filters } from "@/components/filters";
import { PageHeader } from "@/components/page-head";
import { NothingYet, SalesList } from "@/components/selling/list";
import { getShow } from "@/lib/business";
import { billName, billState, requireBillsReader, waitsForMoney } from "@/lib/buying";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { openedAt, pageHref, readPage } from "@/lib/read-page";
import { MANAGER } from "@/lib/roles";
import { daysAfter } from "@/lib/form-starts";
import { memberHas } from "@/lib/session";
import { words } from "@/words";

const W = words.buying;
const S = words.selling;
export const metadata: Metadata = { title: W.title };

/** What people look for most stands first; then the single states. */
const { late: _late, booked: _booked, ...states } = W.state;
const CHOICES: Record<string, string> = { ...W.choices, ...states };

type Props = { searchParams: Promise<{ status?: string; page?: string; at?: string }> };

export default async function BillsPage({ searchParams }: Props) {
  const { supabase, member } = await requireBillsReader();
  const [params, settings, show] = await Promise.all([searchParams, getSettings(), getShow()]);
  const status = params.status && params.status in CHOICES ? params.status : undefined;
  const at = openedAt(params.at);
  const today = todayIso(settings.timezone);
  const { list, total, page } = await readPage(pageFrom(params.page), (from, to) => {
    let query = supabase
      .from("bills")
      .select(
        "id, number, currency, status, due_date, total_minor, paid_minor, credited_minor, counterparties(name)",
        { count: "exact" },
      )
      .lte("created_at", at);
    if (status && status in W.choices) {
      query = query.in("status", ["booked", "partially_paid"]);
      if (status === "overdue") query = query.lt("due_date", today);
      if (status === "soon")
        query = query.gte("due_date", today).lte("due_date", daysAfter(today, 7));
    } else if (status) query = query.eq("status", status);
    // What is to be paid is read by its last day; everything else, the newest first.
    query =
      status && status in W.choices
        ? query.order("due_date")
        : query.order("bill_date", { ascending: false, nullsFirst: true });
    return query.order("created_at", { ascending: false }).order("id").range(from, to);
  });
  const newOne = (
    <WriteLink className={buttonVariants({ variant: "accent" })} href="/bills/new">
      {W.add}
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
            {memberHas(member, MANAGER) ? (
              <WriteLink className={buttonVariants({ variant: "secondary" })} href="/bills/pay">
                {W.paying.title}
              </WriteLink>
            ) : null}
          </>
        }
      />
      <BuyingTabs here="/bills" />
      {total > 0 || status ? (
        <Filters label={S.filter}>
          <div className="flex w-60 flex-col gap-1.5">
            <Label htmlFor="status">{S.show}</Label>
            <Select id="status" name="status" defaultValue={status ?? ""}>
              <option value="">{S.everything}</option>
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
          who={W.supplier}
          dayLabel={S.due}
          amountLabels={[S.total, S.open]}
          pages={{ label: W.title, page, total, hrefFor: pageHref("/bills", { status }, { at }) }}
          rows={list.map((b) => {
            const waits = waitsForMoney(b.status);
            const open = b.total_minor - b.paid_minor - b.credited_minor;
            const due = b.due_date ? show.day(b.due_date) : "";
            const total = show.money(b.total_minor, b.currency);
            return {
              id: b.id,
              href: `/bills/${b.id}`,
              name: billName(b.number),
              customer: b.counterparties?.name ?? "",
              day: due,
              dayShort: waits && due ? W.payBy(due) : total,
              amounts: [
                total,
                waits ? show.money(open, b.currency) : b.status === "draft" ? total : "",
              ],
              state: billState(b.status, waits && b.due_date !== null && b.due_date < today),
            };
          })}
        />
      )}
    </>
  );
}
