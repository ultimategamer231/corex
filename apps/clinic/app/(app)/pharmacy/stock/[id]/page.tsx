import { date, money, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, Pagination, pageFrom } from "@corex/ui/components/pagination";
import { Select } from "@corex/ui/components/select";
import { Stat } from "@corex/ui/components/stat";
import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { MedicineForm } from "@/components/medicine-form";
import { loadMoves, StockHistory } from "@/components/stock-history";
import { StockBadge } from "@/components/stock-table";
import { majorText } from "@/lib/clinic";
import { requireFeature } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { countText, freeStock, loadStock } from "@/lib/pharmacy";
import { ADMIN, PHARMACIST, PHARMACY_VIEW } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { countStock, setMedicinePrice } from "../../actions";

export const metadata: Metadata = { title: "Medicine" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string }> };

/** One medicine: what is left by batch, a count, its price and every change. */
export default async function MedicinePage({ params, searchParams }: Props) {
  const { supabase, member } = await requireRoles(PHARMACY_VIEW);
  await requireFeature("pharmacy");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const page = pageFrom((await searchParams).page);
  const [{ timezone }, [m], batches, moves] = await Promise.all([
    getSettings(),
    loadStock(supabase, id),
    supabase
      .from("medicine_batches")
      .select("id, batch_no, expires_on, units_left")
      .eq("medicine_id", id)
      .gt("units_left", 0)
      .order("expires_on")
      .order("id")
      .limit(200)
      .then(rows),
    loadMoves(supabase, { page, medicine: id }),
  ]);
  if (!m) notFound();
  const today = todayIso(timezone);
  const pharmacist = memberHas(member, PHARMACIST);
  const admin = memberHas(member, ADMIN);
  const price =
    m.price_minor === null || !m.currency
      ? "Not set"
      : m.price_minor === 0
        ? "Free"
        : money(m.price_minor, m.currency);
  return (
    <>
      <PageHeader
        title={m.name}
        description={m.form}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StockBadge medicine={m} today={today} />
            {pharmacist && m.active ? (
              <Link
                className={buttonVariants({ variant: "secondary" })}
                href={`/pharmacy/delivery?medicine=${m.id}`}
              >
                <Plus aria-hidden="true" />
                Add a delivery
              </Link>
            ) : null}
          </div>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat
          label="In stock"
          value={m.in_stock.toLocaleString("en-US")}
          detail={m.promised ? `${freeStock(m)} not promised yet` : undefined}
        />
        <Stat label="Order again at" value={m.low_at.toLocaleString("en-US")} />
        <Stat label="Used in 30 days" value={m.used_30_days.toLocaleString("en-US")} />
        <Stat label="Price for one" value={price} />
      </div>
      <div className="flex flex-col gap-6">
        <Panel
          id="count"
          title={pharmacist ? "Count" : "In stock"}
          caption={`${m.counted_at ? `Last counted on ${date(m.counted_at, timezone)}.` : "Never counted yet."} The batch that ends first is given first.`}
        >
          {batches.length === 0 ? (
            <p className="text-muted">Nothing is left.</p>
          ) : pharmacist ? (
            <ActionForm action={countStock} aria-label="Count this medicine">
              <input type="hidden" name="id" value={m.id} />
              {batches.map((b, i) => {
                const past = b.expires_on < today;
                return (
                  <div
                    key={b.id}
                    className="grid grid-cols-[minmax(0,1fr)_8rem] items-start gap-4 border-b border-border pb-4"
                  >
                    <div>
                      <p className="font-semibold">Until {date(b.expires_on)}</p>
                      <p className="text-[15px] text-ink-soft">
                        {b.batch_no ? `Batch ${b.batch_no}, ` : ""}
                        {countText(b.units_left, m.form)} on paper
                      </p>
                      {past ? (
                        <Badge variant="danger">
                          Past its date: count 0 when it is thrown away
                        </Badge>
                      ) : null}
                    </div>
                    <input type="hidden" name={`batch_${i}`} value={b.id} />
                    <input type="hidden" name={`was_${i}`} value={b.units_left} />
                    <FormField name={`counted_${i}`} label="Counted" required>
                      <Input type="number" inputMode="numeric" min={0} max={1_000_000} />
                    </FormField>
                  </div>
                );
              })}
              <FormField
                name="reason"
                label="Reason"
                hint="Only when a number differs. The Admin sees it."
              >
                <Input autoComplete="off" maxLength={300} />
              </FormField>
              <div>
                <SubmitButton>Save the count</SubmitButton>
              </div>
            </ActionForm>
          ) : (
            <ul className="-my-2 flex flex-col divide-y divide-border">
              {batches.map((b) => (
                <li key={b.id} className="flex items-start justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold">Until {date(b.expires_on)}</p>
                    {b.batch_no ? <p className="text-sm text-muted">Batch {b.batch_no}</p> : null}
                    {b.expires_on < today ? <Badge variant="danger">Past its date</Badge> : null}
                  </div>
                  <p className="font-semibold">{countText(b.units_left, m.form)}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        {admin ? (
          <Panel
            id="price"
            title="Price"
            caption="For one. Write 0 when patients get it free. What is on a bill keeps its price."
          >
            <ActionForm action={setMedicinePrice} aria-label="Set the price">
              <input type="hidden" name="id" value={m.id} />
              <div className="grid max-w-md grid-cols-2 items-start gap-4">
                <FormField name="price" label="Price for one" required>
                  <Input
                    inputMode="decimal"
                    autoComplete="off"
                    defaultValue={m.price_minor === null ? "" : majorText(m.price_minor)}
                  />
                </FormField>
                <FormField name="currency" label="Currency" required>
                  <Select defaultValue={m.currency ?? "USD"}>
                    <option value="USD">US dollars</option>
                    <option value="LRD">Liberian dollars</option>
                  </Select>
                </FormField>
              </div>
              <div>
                <SubmitButton>Save the price</SubmitButton>
              </div>
            </ActionForm>
          </Panel>
        ) : null}
        <Panel id="changes" title="Every change">
          {moves.length ? (
            <>
              <StockHistory label="Changes of this medicine" moves={moves} timezone={timezone} />
              <Pagination
                page={page}
                total={Number(moves[0]?.total ?? 0)}
                pageSize={PAGE_SIZE}
                hrefFor={(n) => `/pharmacy/stock/${m.id}?page=${n}#changes`}
              />
            </>
          ) : (
            <p className="text-muted">Nothing came in or went out yet.</p>
          )}
        </Panel>
        <Panel id="details" title="Details">
          <MedicineForm key={`${m.name}${m.low_at}${m.active}`} medicine={m} />
        </Panel>
      </div>
    </>
  );
}
