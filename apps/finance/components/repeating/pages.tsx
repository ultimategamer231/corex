// The pages of what repeats: the same for invoices and for bills.
import { rows } from "@corex/product/queries";
import { isUuid } from "@corex/product/ids";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmAction } from "@/components/action-form";
import { setRepeating, tryAgain } from "@/app/(app)/invoices/repeating/actions";
import { BuyingTabs } from "@/components/buying/tabs";
import { Filters } from "@/components/filters";
import { PageHeader } from "@/components/page-head";
import { NothingYet, SalesList } from "@/components/selling/list";
import { OnePress, SideCard } from "@/components/selling/side";
import { SellingTabs } from "@/components/selling/tabs";
import { State } from "@/components/state";
import { billValues, loadBillBasics } from "@/lib/bill-form";
import { newBill, newSale } from "@/lib/form-starts";
import { getShow } from "@/lib/business";
import { billName, billState, loadBill } from "@/lib/buying";
import { loadCounterparties } from "@/lib/finance";
import { invoiceName } from "@/lib/invoice-name";
import { canEmail } from "@/lib/mail";
import { pageFrom } from "@/lib/pages";
import { openedAt, pageHref, readPage } from "@/lib/read-page";
import {
  loadRepeating,
  nextMonth,
  REPEAT_PATH,
  type RepeatKind,
  repeatTotal,
  repeatValues,
  rhythm,
} from "@/lib/repeating";
import { MANAGER } from "@/lib/roles";
import { loadSale, loadSaleBasics } from "@/lib/sale-form";
import { invoiceState, loadSellingSettings, loadTaxes, type Look } from "@/lib/selling";
import { requireRoles } from "@/lib/session";
import type { FinanceDb } from "@/lib/supabase";
import { words } from "@/words";
import { RepeatForm, type RepeatValues } from "./repeat-form";

const S = words.selling;
const W = words.repeating;
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px]";

function stateOf(state: string, problem: string | null): { look: Look; label: string } {
  if (state === "running" && problem) return { look: "wrong", label: W.state.stuck };
  return {
    look: state === "running" ? "done" : state === "paused" ? "waits" : "quiet",
    label: W.state[state as keyof typeof W.state],
  };
}

export async function RepeatingList({
  kind,
  searchParams,
}: {
  kind: RepeatKind;
  searchParams: Promise<{ state?: string; page?: string; at?: string }>;
}) {
  const { supabase } = await requireRoles(MANAGER);
  const [params, show, taxes, rules] = await Promise.all([
    searchParams,
    getShow(),
    loadTaxes(supabase),
    loadSellingSettings(supabase),
  ]);
  const state = params.state && params.state in W.state ? params.state : undefined;
  const at = openedAt(params.at);
  const { list, total, page } = await readPage(pageFrom(params.page), (from, to) => {
    let query = supabase
      .from("repeating")
      .select(
        "id, currency, every, every_count, next_on, state, problem, lines, tax_included, counterparties(name)",
        { count: "exact" },
      )
      .eq("kind", kind)
      .lte("created_at", at);
    if (state === "stuck") query = query.eq("state", "running").not("problem", "is", null);
    else if (state) query = query.eq("state", state);
    return query.order("state", { ascending: false }).order("next_on").order("id").range(from, to);
  });
  const path = REPEAT_PATH[kind];
  const add = (
    <Link className={buttonVariants({ variant: "accent" })} href={`${path}/new`}>
      {W.add[kind]}
    </Link>
  );
  return (
    <>
      <PageHeader title={W.title[kind]} description={W.about[kind]} actions={add} />
      {kind === "invoice" ? (
        <SellingTabs here="repeating" />
      ) : (
        <BuyingTabs here="/bills/repeating" />
      )}
      {total > 0 || state ? (
        <Filters label={W.filter}>
          <div className="flex w-60 flex-col gap-1.5">
            <Label htmlFor="state">{S.show}</Label>
            <Select id="state" name="state" defaultValue={state ?? ""}>
              <option value="">{S.everything}</option>
              {Object.entries(W.state).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
        </Filters>
      ) : null}
      {list.length === 0 ? (
        state ? (
          <NothingYet title={words.buying.noneHere} about={words.buying.noneHereAbout} />
        ) : (
          <NothingYet title={W.none[kind]} about={W.about[kind]}>
            {add}
          </NothingYet>
        )
      ) : (
        <SalesList
          label={W.title[kind]}
          first={kind === "invoice" ? words.selling.customer : words.buying.supplier}
          who={W.rhythm}
          dayLabel={W.next}
          amountLabels={[W.amount]}
          pages={{ label: W.title[kind], page, total, hrefFor: pageHref(path, { state }, { at }) }}
          rows={list.map((r) => {
            const day = r.state === "running" ? show.day(r.next_on) : "";
            return {
              id: r.id,
              href: `${path}/${r.id}`,
              name: r.counterparties?.name ?? "",
              customer: rhythm(r.every, r.every_count),
              day,
              dayShort: day ? W.nextOn(day) : "",
              amounts: [show.money(repeatTotal(r, taxes, rules.tax_rounding), r.currency)],
              state: stateOf(r.state, r.problem),
            };
          })}
        />
      )}
    </>
  );
}

/** Everything the form needs, for a new one or for one that exists. */
async function formFor(db: FinanceDb, kind: RepeatKind) {
  const show = await getShow();
  const contacts = await loadCounterparties(db);
  const withEmail = contacts.filter((c) => c.email).map((c) => c.id);
  if (kind === "bill") {
    const basics = await loadBillBasics(db, { office: true, show });
    const { suppliers, main: _main, goods: _goods, maxMb: _maxMb, ...form } = basics.form;
    return { basics, form: { ...form, people: suppliers, withEmail, canEmail: false } };
  }
  const basics = await loadSaleBasics(db, {});
  const { customers, main: _main, ...form } = basics.form;
  return { basics, form: { ...form, people: customers, withEmail, canEmail: canEmail() } };
}

export async function NewRepeating({
  kind,
  searchParams,
}: {
  kind: RepeatKind;
  searchParams: Promise<{ from?: string }>;
}) {
  const { supabase } = await requireRoles(MANAGER);
  const { from } = await searchParams;
  const { basics, form } = await formFor(supabase, kind);
  const start = await firstValues(supabase, kind, isUuid(from) ? from : undefined, basics.today);
  // Somebody who is not used any more is not in the list.
  if (!form.people.some((p) => p.id === start.contact)) start.contact = "";
  return (
    <>
      <PageHeader title={W.add[kind]} back={{ href: REPEAT_PATH[kind], label: W.title[kind] }} />
      <RepeatForm {...form} kind={kind} id={crypto.randomUUID()} start={start} />
    </>
  );
}

/** Of the document somebody wants to repeat, or an empty one. */
async function firstValues(
  db: FinanceDb,
  kind: RepeatKind,
  from: string | undefined,
  today: string,
): Promise<RepeatValues> {
  const plan = { every: "month", count: "1", ends: "", how: "draft" } as const;
  if (kind === "bill") {
    const basics = await loadBillBasics(db, { office: true, show: await getShow() });
    const bill = from ? await loadBill(db, from) : null;
    const v = bill ? billValues(bill, basics) : newBill(basics);
    const day = bill?.bill_date ? nextMonth(bill.bill_date) : today;
    return {
      ...plan,
      contact: v.contact,
      currency: v.currency,
      included: v.included,
      notes: v.notes,
      lines: v.lines,
      reference: "",
      start: day < today ? today : day,
      payDays: daysBetween(bill?.bill_date, bill?.due_date),
    };
  }
  const sale = from ? await loadSale(db, "invoice", from) : null;
  const basics = sale ?? (await loadSaleBasics(db, {}));
  const v = sale ? sale.start : newSale(basics);
  const day = sale ? nextMonth(v.date) : today;
  return {
    ...plan,
    contact: v.contact,
    currency: v.currency,
    included: v.included,
    notes: v.notes,
    lines: v.lines,
    reference: v.reference,
    start: day < today ? today : day,
    payDays: sale ? daysBetween(v.date, v.until) : String(basics.selling.pay_days),
  };
}
const daysBetween = (from?: string | null, to?: string | null) =>
  from && to ? String(Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)) : "";

export async function OneRepeating({
  kind,
  params,
  searchParams,
}: {
  kind: RepeatKind;
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const { supabase } = await requireRoles(MANAGER);
  const [{ id }, { done }] = await Promise.all([params, searchParams]);
  const it = isUuid(id) ? await loadRepeating(supabase, kind, id) : null;
  if (!it) notFound();
  const [show, { form }, made] = await Promise.all([
    getShow(),
    formFor(supabase, kind),
    loadMade(supabase, kind, id),
  ]);
  const state = stateOf(it.state, it.problem);
  const ended = it.state === "ended";
  const name = it.counterparties?.name ?? "";
  const people = form.people.some((p) => p.id === it.contact_id)
    ? form.people
    : [...form.people, { id: it.contact_id, name }];
  return (
    <>
      <PageHeader
        title={name}
        description={[
          rhythm(it.every, it.every_count),
          it.state === "running" ? W.nextOn(show.day(it.next_on)) : null,
        ]
          .filter(Boolean)
          .join(". ")}
        back={{ href: REPEAT_PATH[kind], label: W.title[kind] }}
        sign={<State look={state.look}>{state.label}</State>}
        actions={
          ended ? null : (
            <>
              <OnePress
                action={setRepeating}
                fields={{ id, state: it.state === "running" ? "paused" : "running" }}
                variant="secondary"
              >
                {it.state === "running" ? W.pause : W.goOn}
              </OnePress>
              <ConfirmAction
                action={setRepeating}
                fields={{ id, state: "ended" }}
                triggerLabel={W.end}
                triggerSize="md"
                title={W.endAsk}
                description={W.endAbout}
                confirmLabel={W.end}
              />
            </>
          )
        }
      />
      {done === "saved" ? (
        <Alert tone="success" className="mb-5">
          {W.saved}
        </Alert>
      ) : null}
      <div className="flex flex-col gap-5">
        {it.problem && it.state === "running" ? (
          <div className="border-danger-edge flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-danger-subtle p-4 sm:px-6">
            <div className="min-w-0">
              <h2 className="font-semibold text-danger">{W.problem}</h2>
              <p>{it.problem}</p>
            </div>
            <OnePress action={tryAgain} fields={{ id }} variant="secondary">
              {W.again}
            </OnePress>
          </div>
        ) : null}
        {it.state === "paused" ? <p className="text-muted">{W.goOnAbout}</p> : null}
        <SideCard title={W.made}>
          {made.length === 0 ? (
            <p className="text-muted">{W.madeNone}</p>
          ) : (
            <ul className="divide-y divide-border">
              {made.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-x-4 py-1">
                  <Link
                    href={`/${kind === "invoice" ? "invoices" : "bills"}/${m.id}`}
                    className={link}
                  >
                    {m.name}
                  </Link>
                  <span className="text-muted">{m.day ? show.day(m.day) : ""}</span>
                  <State look={m.state.look}>{m.state.label}</State>
                </li>
              ))}
            </ul>
          )}
        </SideCard>
        {ended ? null : (
          <RepeatForm
            key={it.revision}
            {...form}
            people={people}
            kind={kind}
            id={id}
            start={repeatValues(it, form.country)}
            editing
          />
        )}
      </div>
    </>
  );
}

/** The last ten it made. */
async function loadMade(db: FinanceDb, kind: RepeatKind, id: string) {
  const made = rows(
    await db
      .from("repeating_made")
      .select("document_id")
      .eq("repeating_id", id)
      .order("period", { ascending: false })
      .limit(10),
  ).map((m) => m.document_id);
  if (made.length === 0) return [];
  if (kind === "bill") {
    const bills = rows(
      await db.from("bills").select("id, number, status, bill_date").in("id", made),
    );
    return bills
      .sort((a, b) => made.indexOf(a.id) - made.indexOf(b.id))
      .map((b) => ({
        id: b.id,
        name: b.number ? words.buying.bill(b.number) : billName(null),
        day: b.bill_date,
        state: billState(b.status, false),
      }));
  }
  const invoices = rows(
    await db
      .from("sales_invoices")
      .select("id, number, prefix, series, old_number, status, issue_date")
      .in("id", made),
  );
  return invoices
    .sort((a, b) => made.indexOf(a.id) - made.indexOf(b.id))
    .map((i) => ({
      id: i.id,
      name: i.number === null ? S.draftInvoice : S.invoice(invoiceName(i)),
      day: i.issue_date,
      state: invoiceState(i.status, false),
    }));
}
