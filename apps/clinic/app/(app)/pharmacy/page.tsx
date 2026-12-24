import { formatDateTime } from "@corex/core/dates";
import { longDay, money, personName, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { Stat } from "@corex/ui/components/stat";
import { cn } from "@corex/ui/lib/utils";
import {
  BedDouble,
  CalendarClock,
  ChevronRight,
  ClipboardCheck,
  Lock,
  Pill,
  Plus,
  ShoppingBasket,
  TriangleAlert,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { AllergyBanner } from "@/components/patient-picker";
import { PharmacyPrepare } from "@/components/pharmacy-prepare";
import { PharmacyTabs } from "@/components/pharmacy-tabs";
import { StockTable } from "@/components/stock-table";
import { ageText, shortName } from "@/lib/clinic";
import { getFeatures, requireFeature } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import {
  byNeed,
  canServe,
  type Counter,
  COUNTER_STATE,
  counters,
  countText,
  endsSoon,
  freeStock,
  groupBy,
  isLow,
  loadStock,
  pharmacyList,
  type PharmacyLine,
  pharmacyWards,
  SOON_DAYS,
  type Stock,
  stockState,
  suggestQuantity,
} from "@/lib/pharmacy";
import { medicineUse } from "@/lib/prescriptions";
import { PHARMACIST, PHARMACY_VIEW } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { giveMedicines, undoMedicine } from "./actions";

export const metadata: Metadata = { title: "Pharmacy" };

type Props = { searchParams: Promise<{ open?: string }> };

/** Who waits at the counter, and the medicines that need somebody first. */
export default async function PharmacyPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles(PHARMACY_VIEW);
  await requireFeature("pharmacy");
  // The Admin looks after prices and counts, and never sees who got which medicine (CLN-01).
  if (!memberHas(member, PHARMACIST)) redirect("/pharmacy/stock");
  const [{ timezone }, { on }] = await Promise.all([getSettings(), getFeatures()]);
  const today = todayIso(timezone);
  const hasWards = on.has("wards");
  const [{ open }, lines, all, inWards] = await Promise.all([
    searchParams,
    pharmacyList(supabase, "open"),
    loadStock(supabase),
    hasWards ? pharmacyWards(supabase) : [],
  ]);
  const list = counters(lines);
  const waiting = list.filter(canServe).length;
  // The address holds the patient: the list refreshes, and the form must not jump to another.
  if (!isUuid(open) && list[0]) redirect(`/pharmacy?open=${list[0].encounter}`);
  const chosen = list.find((c) => c.encounter === open);
  const stock = all.filter((m) => m.active);
  const first = byNeed(stock, today).filter((m) => stockState(m, today) !== "enough");
  const wards = [...groupBy(inWards, (l) => l.ward_id)];

  return (
    <>
      <PageHeader
        title="Pharmacy"
        description={longDay(today)}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              className={buttonVariants({ variant: "secondary" })}
              href="/pharmacy/stock?list=count"
            >
              <ClipboardCheck aria-hidden="true" />
              Count the stock
            </Link>
            <Link className={buttonVariants({ variant: "accent" })} href="/pharmacy/delivery">
              <Plus aria-hidden="true" />
              Add a delivery
            </Link>
          </div>
        }
      />
      <AutoRefresh />
      <PharmacyTabs active="counter" pharmacist wards={hasWards} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat icon={<ShoppingBasket />} label="To give out" value={waiting} detail="patients" />
        <Stat
          icon={<TriangleAlert />}
          label="Running low"
          value={stock.filter(isLow).length}
          detail="medicines"
          href="/pharmacy/stock?list=order"
        />
        <Stat
          icon={<CalendarClock />}
          label={`Expire in ${SOON_DAYS} days`}
          value={stock.filter((m) => endsSoon(m, today)).length}
          detail="medicines"
          href="/pharmacy/stock?list=soon"
        />
        <Stat
          icon={<Pill />}
          label="Medicines"
          value={stock.length}
          detail="on the list"
          href="/pharmacy/stock"
        />
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(22rem,1fr)]">
        <div className="flex min-w-0 flex-col gap-6 xl:order-2">
          {chosen ? (
            <CounterCard
              key={chosen.encounter}
              counter={chosen}
              stock={stock}
              today={today}
              timezone={timezone}
            />
          ) : (
            <EmptyState
              icon={<Pill />}
              title={open ? "This patient is done" : "Nobody waits for a medicine"}
              description={
                list.length
                  ? "Choose the next patient below."
                  : "A new prescription appears here by itself."
              }
            />
          )}
          {list.length || wards.length ? (
            <Panel id="next" title="Next">
              <ul className="-my-2 flex flex-col divide-y divide-border">
                {list
                  .filter((c) => c !== chosen)
                  .map((c) => (
                    <NextRow key={c.encounter} counter={c} timezone={timezone} />
                  ))}
                {wards.map(([id, of]) => {
                  const patients = new Set(of.map((l) => l.patient_id)).size;
                  return (
                    <li key={id}>
                      <Link
                        href={`/pharmacy/ward?ward=${id}`}
                        className="flex min-h-14 items-center gap-3 py-2"
                      >
                        <BedDouble aria-hidden="true" className="size-5 shrink-0 text-primary" />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold">{of[0]?.ward_name}</span>
                          <span className="block text-sm text-muted">
                            {patients} {patients === 1 ? "patient" : "patients"} with medicines
                          </span>
                        </span>
                        <Badge variant="info">Ward</Badge>
                        <ChevronRight aria-hidden="true" className="size-4 text-muted" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-4 xl:order-1">
          <Panel
            id="stock"
            title="Stock"
            caption="The ones that need you first."
            link={{ href: "/pharmacy/stock", label: "All medicines" }}
          >
            {first.length ? (
              <StockTable label="Stock" stock={first.slice(0, 10)} today={today} />
            ) : (
              <p className="text-muted">
                {stock.length
                  ? "There is enough of everything."
                  : "No medicine is on the list yet. Add the first ones under All medicines."}
              </p>
            )}
          </Panel>
          <p className="flex gap-3 rounded-xl bg-surface-muted p-4 text-[15px] text-ink-soft">
            <Lock aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
            Stock changes only by a delivery, a medicine given out, or a count. A count that differs
            needs a reason, and the Admin sees it.
          </p>
        </div>
      </div>
    </>
  );
}

function NextRow({ counter, timezone }: { counter: Counter; timezone: string }) {
  const [line] = counter.lines;
  if (!line) return null;
  const { label, variant } = COUNTER_STATE[counter.state];
  const n = counter.lines.length;
  return (
    <li>
      <Link
        href={`/pharmacy?open=${counter.encounter}#counter`}
        className="flex min-h-14 items-center gap-3 py-2"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{personName(line)}</span>
          <span className="block text-sm text-muted">
            {n} {n === 1 ? "medicine" : "medicines"}, {formatDateTime(line.written_at, timezone)}
          </span>
        </span>
        <Badge variant={variant}>{label}</Badge>
        <ChevronRight aria-hidden="true" className="size-4 text-muted" />
      </Link>
    </li>
  );
}

function CounterCard({
  counter,
  stock,
  today,
  timezone,
}: {
  counter: Counter;
  stock: Stock[];
  today: string;
  timezone: string;
}) {
  const [person] = counter.lines;
  if (!person) return null;
  const fresh = counter.lines.filter((l) => l.state === "new");
  const ready = counter.lines.filter((l) => l.state === "ready" && !l.stopped);
  const others = counter.lines.filter((l) => !fresh.includes(l) && !ready.includes(l));
  const age = ageText(person.date_of_birth, today);
  return (
    <section
      id="counter"
      aria-labelledby="counter-name"
      className="flex scroll-mt-24 flex-col gap-4 rounded-xl border border-border bg-background p-5"
    >
      <div>
        <h2 id="counter-name" className="font-display text-xl font-bold">
          {personName(person)}
        </h2>
        <p className="text-[15px] text-muted">
          {[person.patient_number, age].filter(Boolean).join(", ")}
        </p>
        <p className="text-[15px] text-muted">
          {shortName(person.doctor_name ?? "Doctor")}, {formatDateTime(person.written_at, timezone)}
        </p>
      </div>
      <AllergyBanner hasAllergies={person.has_allergies} notes={person.allergy_notes} />
      {ready.length ? (
        <ActionForm action={giveMedicines} aria-label="Give the medicines">
          <ul className="flex flex-col divide-y divide-border">
            {ready.map((l) => (
              <Prepared key={l.item_id} line={l}>
                <input type="hidden" name="ids" value={l.dispensing_id ?? ""} />
              </Prepared>
            ))}
          </ul>
          <SubmitButton variant="accent" size="lg" className="w-full">
            Given to the patient
          </SubmitButton>
        </ActionForm>
      ) : null}
      {ready.length ? (
        <div className="flex flex-wrap gap-2">
          {ready.map((l) => (
            <TakeBack key={l.item_id} line={l} />
          ))}
        </div>
      ) : null}
      {others.length ? (
        <ul className="flex flex-col divide-y divide-border border-t border-border">
          {others.map((l) => (
            <Prepared key={l.item_id} line={l}>
              <div className="mt-2">
                <TakeBack line={l} />
              </div>
            </Prepared>
          ))}
        </ul>
      ) : null}
      {fresh.length ? (
        <div className={cn(counter.lines.length > fresh.length && "border-t border-border pt-4")}>
          <PharmacyPrepare
            key={fresh.map((l) => l.item_id).join()}
            allergies={person.has_allergies}
            lines={fresh.map((l) => ({
              id: l.item_id,
              medicine: l.medicine,
              use: medicineUse(l),
              note: l.note,
              match: l.medicine_id,
              quantity: suggestQuantity(l, l.form),
            }))}
            choices={stock.map((m) => ({
              id: m.id,
              name: m.name,
              left: `${countText(freeStock(m), m.form)} left`,
              price_minor: m.price_minor,
              currency: m.currency,
            }))}
          />
        </div>
      ) : null}
    </section>
  );
}

function billText(l: PharmacyLine): string {
  if (l.amount_minor === null || !l.currency) return "Free";
  const amount = money(l.amount_minor, l.currency);
  if (l.before_paying) return `${amount}, paid later`;
  return l.state === "ready" ? `Paid, ${amount}` : amount;
}
function Prepared({ line: l, children }: { line: PharmacyLine; children?: React.ReactNode }) {
  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{l.stock_name ?? l.medicine}</p>
          <p className="text-[15px] text-ink-soft">{medicineUse(l)}</p>
          {l.note ? <p className="text-sm text-muted">{l.note}</p> : null}
        </div>
        <p className="shrink-0 font-bold">{countText(l.quantity ?? 0, l.form ?? "piece")}</p>
      </div>
      <p className="mt-1 text-[15px]">
        {l.stopped ? (
          <Badge variant="danger">The doctor took it off. Do not give it.</Badge>
        ) : l.state === "to_pay" ? (
          <Badge variant="warning">{billText(l)}, waits for the cashier</Badge>
        ) : l.state === "refund" ? (
          <Badge variant="warning">{billText(l)}, the money goes back</Badge>
        ) : (
          <Badge variant="brand">{billText(l)}</Badge>
        )}
      </p>
      {children}
    </li>
  );
}
function TakeBack({ line }: { line: PharmacyLine }) {
  return (
    <ConfirmAction
      action={undoMedicine}
      fields={{ id: line.dispensing_id ?? "" }}
      triggerLabel={`Change ${line.stock_name ?? line.medicine}`}
      title="Start again with this medicine?"
      description="It goes back to the start, and nothing is to be paid. When it is on a bill, the cashier gives the money back first."
      confirmLabel="Start again"
      reasonLabel="Reason"
    />
  );
}
