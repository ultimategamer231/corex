import { WriteLink } from "@/components/reads";
import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type * as React from "react";
import { ConfirmAction } from "@/components/action-form";
import { Card, CardHead } from "@/components/card";
import { PhotoList } from "@/components/money/photo-list";
import { Versions } from "@/components/attention/versions";
import { PlaceCard } from "@/components/labels/place-card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { OnePress, SideCard } from "@/components/selling/side";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import {
  type Bill,
  billName,
  billState,
  loadBill,
  loadSupplierCredits,
  requireBillsReader,
  similarBill,
  waitsForMoney,
} from "@/lib/buying";
import { canSpread, spreadHref, spreadsOf } from "@/lib/costs";
import { signedFiles } from "@/lib/files";
import { getSettings } from "@/lib/org";
import { pageFrom, pageOf } from "@/lib/pages";
import { runHolding } from "@/lib/paying";
import { pageHref } from "@/lib/read-page";
import { MANAGER, READERS } from "@/lib/roles";
import { memberHas } from "@/lib/session";
import type { Show } from "@/lib/show";
import { loadVersions } from "@/lib/versions";
import { words } from "@/words";
import { bookBill, cancelBuying, deleteBill, putSupplierCredit } from "../actions";

const W = words.buying;
const S = words.selling;
export const metadata: Metadata = { title: W.title };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string; lines?: string }>;
};
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px]";

/** One bill of a supplier: what it says, its photos, and what was paid of it. */
export default async function BillPage({ params, searchParams }: Props) {
  const { supabase, member } = await requireBillsReader();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const bill = isUuid(id) ? await loadBill(supabase, id) : null;
  if (!bill) notFound();
  const office = memberHas(member, MANAGER);
  const isStaff = !memberHas(member, READERS);
  const draft = bill.status === "draft";
  const waits = waitsForMoney(bill.status);
  const [show, settings, files, allocations, credits, extras, goods] = await Promise.all([
    getShow(),
    getSettings(),
    signedFiles(bill.bill_files.map((f) => f.file_id)),
    supabase
      .from("bill_allocations")
      .select(
        "id, amount_minor, allocated_on, payment_id, credit_id, note_id, tax_kept_id, supplier_payments(number), supplier_notes(id, number, reason, total_minor), supplier_taxes(name, payment_id)",
      )
      .eq("bill_id", id)
      .eq("status", "posted")
      .order("allocated_on")
      .order("created_at")
      .limit(200)
      .then(rows),
    waits && office ? loadSupplierCredits(supabase, bill.contact_id) : [],
    supabase
      .from("bills")
      .select("id, number, total_minor, currency, counterparties(name)")
      .eq("goods_bill_id", id)
      .neq("status", "void")
      .order("bill_date")
      .limit(50)
      .then(rows),
    bill.goods_bill_id
      ? supabase
          .from("bills")
          .select("id, number, counterparties(name)")
          .eq("id", bill.goods_bill_id)
          .maybeSingle()
          .then(rows)
      : null,
  ]);
  const [spreadable, spreads] = await Promise.all([
    office && !draft && bill.status !== "void" && canSpread(supabase, "bill", id),
    isStaff ? [] : spreadsOf(supabase, id),
  ]);
  const held = waits && !isStaff ? await runHolding(supabase, { bill: id }) : null;
  const versions = draft ? await loadVersions(supabase, id, show) : [];
  const today = todayIso(settings.timezone);
  const money = (minor: number) => show.money(minor, bill.currency);
  const state = billState(bill.status, waits && bill.due_date !== null && bill.due_date < today);
  const twin = draft ? await similarBill(supabase, bill, bill.bill_date ?? today) : null;
  const fits = credits.filter((c) => c.currency === bill.currency);
  const said =
    query.done && query.done in W.done ? W.done[query.done as keyof typeof W.done] : null;
  const facts: [string, React.ReactNode][] = [
    [
      W.supplier,
      <Link key="supplier" className={link} href={`/counterparties/${bill.contact_id}`}>
        {bill.supplier}
      </Link>,
    ],
    [W.date, bill.bill_date ? show.day(bill.bill_date) : ""],
    [W.payUntil, bill.due_date ? show.day(bill.due_date) : ""],
    [
      W.forGoods,
      goods ? (
        <Link key="goods" className={link} href={`/bills/${goods.id}`}>
          {[goods.counterparties?.name, billName(goods.number)].filter(Boolean).join(", ")}
        </Link>
      ) : null,
    ],
    [W.notes, bill.notes],
    ...spreads.map((s): [string, React.ReactNode] => [
      words.costs.title,
      <Link key={s.id} className={link} href={`/costs/${s.id}`}>
        {s.name}
      </Link>,
    ]),
  ];
  return (
    <>
      <PageHeader
        title={draft ? W.draft : bill.number ? W.bill(bill.number) : `${W.title}: ${W.noNumber}`}
        back={{ href: "/bills", label: W.backTo }}
        sign={<State look={state.look}>{state.label}</State>}
        actions={
          draft ? (
            <>
              {twin ? null : (
                <OnePress action={bookBill} fields={{ id }} variant="accent">
                  {W.finishNow}
                </OnePress>
              )}
              <WriteLink
                href={`/bills/${id}/edit`}
                className={buttonVariants({ variant: "secondary" })}
              >
                {W.change}
              </WriteLink>
              <ConfirmAction
                action={deleteBill}
                fields={{ id }}
                triggerLabel={W.deleteDraft}
                triggerSize="md"
                title={W.deleteAsk}
                description={W.deleteAbout}
                confirmLabel={W.deleteDraft}
              />
            </>
          ) : waits && office && !held ? (
            <WriteLink
              href={`/bills/pay?supplier=${bill.contact_id}&bill=${id}`}
              className={buttonVariants({ variant: "accent" })}
            >
              {W.pay}
            </WriteLink>
          ) : null
        }
      />
      {said ? (
        <Alert tone={query.done === "both" ? "warning" : "success"} className="mb-5">
          {said}
        </Alert>
      ) : null}
      {held ? (
        <Alert tone="info" className="mb-5">
          {words.paying.billIn(String(held.number))}{" "}
          <Link className={link} href={`/paying/${held.id}`}>
            {words.paying.openRun}
          </Link>
        </Alert>
      ) : null}
      {twin ? (
        <section
          aria-labelledby="similar"
          className="border-wait-edge mb-5 rounded-xl border bg-warning-subtle p-4 sm:px-6"
        >
          <h2 id="similar" className="font-display text-[19px] font-bold">
            {W.similar}
          </h2>
          <p className="mt-0.5 mb-3">
            {W.similarAbout(money(twin.total_minor), show.day(twin.bill_date ?? today))}
          </p>
          <div className="flex flex-wrap items-start gap-2.5">
            <Link href={`/bills/${twin.id}`} className={buttonVariants({ variant: "secondary" })}>
              {W.similarSee}
            </Link>
            <OnePress action={bookBill} fields={{ id, sure: "yes" }}>
              {W.similarNo}
            </OnePress>
          </div>
        </section>
      ) : null}
      {bill.status === "void" ? (
        <p className="border-danger-edge mb-5 rounded-lg border bg-danger-subtle px-4 py-3 text-danger">
          {bill.void_reason}
        </p>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-5">
          <Card>
            <dl className="grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-[13rem_1fr] sm:items-center sm:px-6 sm:py-5">
              {facts
                .filter(([, value]) => Boolean(value))
                .map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-muted max-sm:-mb-2.5 max-sm:text-sm">{label}</dt>
                    <dd className="min-w-0 break-words whitespace-pre-line">{value}</dd>
                  </div>
                ))}
            </dl>
            {bill.starting_id ? (
              <p className="border-t border-border px-4 py-3 text-muted sm:px-6">{W.starting}</p>
            ) : bill.booked_on && bill.booked_on !== bill.bill_date ? (
              <p className="border-t border-border px-4 py-3 text-muted sm:px-6">
                {W.countsFrom(show.day(bill.booked_on))}
              </p>
            ) : null}
          </Card>
          {bill.lines.length > 0 ? (
            <Lines bill={bill} show={show} page={pageFrom(query.lines)} />
          ) : null}
          <PhotoList files={files} />
        </div>
        <div className="flex flex-col gap-4">
          <Versions list={versions} edit={`/bills/${id}/edit`} />
          {(held ? [] : fits).map((c) => (
            <SideCard key={c.id}>
              <p className="mb-3">{W.creditOf(money(c.left))}</p>
              <OnePress
                action={putSupplierCredit}
                fields={{
                  id: crypto.randomUUID(),
                  credit: c.id,
                  bill: id,
                  amount: String(Math.min(c.left, bill.open)),
                }}
              >
                {W.putCredit(money(Math.min(c.left, bill.open)))}
              </OnePress>
            </SideCard>
          ))}
          {draft || bill.status === "void" ? null : (
            <SideCard title={W.money}>
              <p className="text-sm text-muted">{bill.open > 0 ? W.stillOpen : W.nothingOpen}</p>
              {bill.open > 0 ? (
                <p className="font-display text-[26px] leading-tight font-bold tabular-nums">
                  {money(bill.open)}
                </p>
              ) : null}
              {allocations.length > 0 ? (
                <ul className="mt-3 max-h-96 divide-y divide-border overflow-y-auto border-t border-border">
                  {allocations.map((a) => {
                    const day = show.shortDay(a.allocated_on);
                    return (
                      <li key={a.id} className="py-2.5">
                        <p className="flex justify-between gap-3">
                          <span>
                            {a.payment_id
                              ? W.paidOn(day)
                              : a.note_id
                                ? W.creditedOn(day)
                                : a.supplier_taxes
                                  ? words.kept.back(a.supplier_taxes.name)
                                  : W.usedOn(day)}
                          </span>
                          <span className="font-semibold tabular-nums">
                            {money(a.amount_minor)}
                          </span>
                        </p>
                        {a.payment_id ? (
                          <Link
                            href={`/bills/payments/${a.payment_id}`}
                            className={`${link} text-sm`}
                          >
                            {W.payment(String(a.supplier_payments?.number ?? ""))}
                          </Link>
                        ) : null}
                        {a.supplier_notes ? (
                          <p className="text-sm text-muted">
                            {[a.supplier_notes.number, a.supplier_notes.reason]
                              .filter(Boolean)
                              .join(": ")}
                          </p>
                        ) : null}
                        {a.supplier_taxes ? <p className="text-sm text-muted">{day}</p> : null}
                        {office && !a.payment_id && !a.supplier_taxes ? (
                          <div className="mt-1.5">
                            <ConfirmAction
                              action={cancelBuying}
                              fields={
                                a.note_id
                                  ? { id: a.note_id, what: "note" }
                                  : { id: a.id, what: "credit_use" }
                              }
                              triggerLabel={a.note_id ? W.crediting.cancel : W.takeBack}
                              title={a.note_id ? W.crediting.cancelAsk : W.takeBackAsk}
                              description={a.note_id ? W.crediting.cancelAbout : W.takeBackAbout}
                              confirmLabel={a.note_id ? W.crediting.cancel : W.takeBack}
                              reasonLabel={W.reason}
                            />
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </SideCard>
          )}
          <PlaceCard
            db={supabase}
            kind="bill"
            id={id}
            change={office && !draft && bill.status !== "void"}
            reads={!isStaff}
          />
          {extras.length > 0 ? (
            <SideCard title={W.extras}>
              <ul>
                {extras.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-3">
                    <Link className={link} href={`/bills/${e.id}`}>
                      {e.counterparties?.name}
                    </Link>
                    <span className="tabular-nums">{show.money(e.total_minor, e.currency)}</span>
                  </li>
                ))}
              </ul>
            </SideCard>
          ) : null}
          {office && !draft && bill.status !== "void" ? (
            <SideCard title={words.menu.more}>
              <div className="flex flex-wrap gap-2.5">
                {bill.starting_id ? null : (
                  <Link
                    href={`/bills/${id}/credit`}
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                  >
                    {W.credit}
                  </Link>
                )}
                {bill.starting_id ? null : (
                  <WriteLink
                    href={`/bills/repeating/new?from=${id}`}
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                  >
                    {words.repeating.repeat}
                  </WriteLink>
                )}
                {spreadable ? (
                  <WriteLink
                    href={spreadHref("bill", id)}
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                  >
                    {words.costs.button}
                  </WriteLink>
                ) : null}
                {allocations.length === 0 && !bill.starting_id ? (
                  <ConfirmAction
                    action={cancelBuying}
                    fields={{ id, what: "bill" }}
                    triggerLabel={W.cancel}
                    title={W.cancelAsk}
                    description={W.cancelAbout}
                    confirmLabel={W.cancel}
                    reasonLabel={W.reason}
                  />
                ) : null}
              </div>
            </SideCard>
          ) : null}
        </div>
      </div>
    </>
  );
}

/** What was bought, ten lines at a time, and what it comes to. */
function Lines({ bill, show, page }: { bill: Bill; show: Show; page: number }) {
  const { currency } = bill;
  const withTax = bill.tax_minor > 0;
  const sums = withTax
    ? [
        [W.beforeTax, bill.total_minor - bill.tax_minor],
        [W.tax, bill.tax_minor],
      ]
    : [];
  return (
    <TableScroll
      label={W.whatYouBought}
      head={<CardHead id="lines" title={W.whatYouBought} />}
      foot={
        <Pages
          label={W.whatYouBought}
          page={page}
          total={bill.lines.length}
          hrefFor={pageHref(`/bills/${bill.id}`, {}, { name: "lines" })}
        />
      }
    >
      <Table>
        <thead>
          <tr>
            <Th>{S.item}</Th>
            <Th className="@max-2xl:hidden">{S.category}</Th>
            <Th numeric className="@max-2xl:hidden">
              {S.quantity}
            </Th>
            <Th numeric className="@max-2xl:hidden">
              {S.price}
            </Th>
            {withTax ? (
              <Th numeric className="@max-xl:hidden">
                {W.tax}
              </Th>
            ) : null}
            <Th numeric>{S.amount}</Th>
          </tr>
        </thead>
        <tbody>
          {pageOf(bill.lines, page).map((l) => {
            const onlyTax = l.amount_minor === 0 && l.tax_minor > 0;
            return (
              <tr key={l.id}>
                <Td>
                  <span className="font-medium break-words">{l.description}</span>
                  {[
                    l.note,
                    l.cost_tax_minor > 0 ? W.costTax(show.money(l.cost_tax_minor, currency)) : null,
                  ]
                    .filter(Boolean)
                    .map((text) => (
                      <span key={text} className="block text-sm text-muted">
                        {text}
                      </span>
                    ))}
                  <span className="block text-sm text-muted @2xl:hidden">
                    {l.chart_accounts?.name}
                  </span>
                </Td>
                <Td className="@max-2xl:hidden">{l.chart_accounts?.name}</Td>
                <Td numeric className="@max-2xl:hidden">
                  {onlyTax ? "" : show.figure(l.quantity)}
                </Td>
                <Td numeric className="@max-2xl:hidden">
                  {onlyTax ? W.onlyTax : show.amount(l.unit_price_minor, currency)}
                </Td>
                {withTax ? (
                  <Td numeric className="@max-xl:hidden">
                    {l.tax_minor > 0 ? show.amount(l.tax_minor, currency) : ""}
                  </Td>
                ) : null}
                <Td numeric>
                  {show.amount(
                    onlyTax ? l.tax_minor : l.amount_minor + (bill.tax_included ? l.tax_minor : 0),
                    currency,
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      <dl className="grid gap-1.5 border-t border-border-strong bg-surface px-4 py-4 tabular-nums sm:px-6">
        {sums.map(([label, minor]) => (
          <div key={label} className="flex justify-between gap-4 text-ink-soft">
            <dt>{label}</dt>
            <dd>{show.money(minor, currency)}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-4">
          <dt className="font-semibold">{W.total}</dt>
          <dd className="font-display text-[22px] leading-tight font-bold">
            {show.money(bill.total_minor, currency)}
          </dd>
        </div>
      </dl>
    </TableScroll>
  );
}
