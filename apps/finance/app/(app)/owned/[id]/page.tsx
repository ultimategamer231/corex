import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { changeThing, undoThing } from "@/app/(app)/owned/actions";
import { ConfirmAction } from "@/components/action-form";
import { CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { WriteLink } from "@/components/reads";
import { SideCard } from "@/components/selling/side";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { ChangeThingFields } from "@/components/things/thing-form";
import { forInput } from "@/lib/amounts";
import { getBusiness, getShow } from "@/lib/business";
import { countMonths } from "@/lib/costs";
import { loadLabels } from "@/lib/labels";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { requirePartPage } from "@/lib/part-page";
import { pageHref, readPage } from "@/lib/read-page";
import { boughtHref, thingState } from "@/lib/things";
import { words } from "@/words";

const W = words.things;
const F = W.facts;
export const metadata: Metadata = { title: W.title };
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; done?: string }>;
};
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2";

/** One thing the business owns: what it is worth, month by month (FIN-55). */
export default async function ThingPage({ params, searchParams }: Props) {
  const { supabase, office } = await requirePartPage("things");
  const [{ id }, query, show, business, settings] = await Promise.all([
    params,
    searchParams,
    getShow(),
    getBusiness(),
    getSettings(),
  ]);
  if (!isUuid(id)) notFound();
  if (office) await countMonths(supabase, todayIso(settings.timezone));
  const t = await supabase.from("thing_list").select("*").eq("id", id).maybeSingle().then(rows);
  if (!t) notFound();
  const [steps, labels, money] = await Promise.all([
    readPage(pageFrom(query.page), (from, to) =>
      supabase
        .from("thing_steps")
        .select("id, n, month, amount_minor, state, journal_entries(entry_no)", { count: "exact" })
        .eq("thing_id", id)
        .in("state", t.state === "sold" || t.state === "gone" ? ["booked"] : ["booked", "waiting"])
        .order("n")
        .range(from, to),
    ),
    loadLabels(supabase, [t.branch_id]),
    t.money_id
      ? supabase
          .from("money_entries")
          .select("amount_minor, currency, status")
          .eq("id", t.money_id)
          .maybeSingle()
          .then(rows)
      : null,
  ]);
  const main = business.main_currency;
  const sign = thingState(t);
  const here = t.state === "running" || t.state === "done";
  const ended = t.state === "sold" || t.state === "gone";
  const source = boughtHref(t.source_kind, t.source_id);
  const facts: [string, string | null | undefined][] = [
    [W.cost, show.money(t.cost_minor, main)],
    [F.lost, show.money(t.lost_minor, main)],
    [F.before, t.before_minor ? show.money(t.before_minor, main) : null],
    [F.end, t.first_month && here ? show.money(t.end_minor, main) : null],
    [F.next, t.next_minor && here ? show.money(t.next_minor, main) : null],
    [F.until, t.last_month && here ? show.month(t.last_month) : null],
    [F.ended, t.ended_on ? show.day(t.ended_on) : null],
    [
      F.brought,
      money && money.status !== "void" ? show.money(money.amount_minor, money.currency) : null,
    ],
    [W.category, t.account_name],
    [W.bought, show.day(t.bought_on ?? "")],
    [W.code, t.code],
    [W.place, t.place],
    [W.branch, t.branch_name],
    [W.note, t.note],
  ];
  const done = query.done === "saved" ? W.saved : query.done === "left" && ended ? W.left : null;
  return (
    <>
      <PageHeader
        title={t.name ?? ""}
        back={{ href: "/owned", label: W.back }}
        sign={<State look={sign.look}>{sign.label}</State>}
        actions={
          office && here ? (
            <>
              <WriteLink
                href={`/owned/${id}/end`}
                className={buttonVariants({ variant: "secondary" })}
              >
                {W.leave}
              </WriteLink>
              <DialogForm
                action={changeThing}
                button={W.change}
                title={W.changeTitle}
                about={W.changeAbout}
              >
                <ChangeThingFields
                  thing={{
                    id,
                    name: t.name ?? "",
                    code: t.code ?? "",
                    place: t.place ?? "",
                    note: t.note ?? "",
                    branch: t.branch_id ?? "",
                    end: forInput(t.end_minor ?? 0, main, business.country),
                    months: t.months_left ? String(t.months_left) : "",
                    revision: t.revision ?? 0,
                  }}
                  branches={labels.branches}
                  main={main}
                />
              </DialogForm>
            </>
          ) : null
        }
      />
      {done ? (
        <Alert tone="success" className="mb-5">
          {done}
        </Alert>
      ) : null}
      {t.reason ? (
        <Alert tone="info" className="mb-5">
          {t.ended_on ? W.because(show.day(t.ended_on), t.reason) : t.reason}
        </Alert>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <TableScroll
          label={W.months}
          head={<CardHead id="months" title={W.months} line={steps.list.length === 0} />}
          foot={
            <Pages
              label={W.months}
              page={steps.page}
              total={steps.total}
              hrefFor={pageHref(`/owned/${id}`, {})}
            />
          }
        >
          {steps.list.length === 0 ? (
            <p className="px-4 py-5 text-muted sm:px-6">{W.noMonths}</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{W.month}</Th>
                  <Th>{W.state}</Th>
                  <Th numeric>{W.part}</Th>
                </tr>
              </thead>
              <tbody>
                {steps.list.map((s) => (
                  <tr key={s.id}>
                    <Td>{show.month(s.month)}</Td>
                    <Td className="py-1">
                      {s.journal_entries ? (
                        <Link className={link} href={`/journal/${s.journal_entries.entry_no}`}>
                          {W.stepStates.booked}
                        </Link>
                      ) : (
                        <span className="inline-flex min-h-11 items-center text-muted">
                          {W.stepStates[s.state as keyof typeof W.stepStates]}
                        </span>
                      )}
                    </Td>
                    <Td numeric>{show.amount(s.amount_minor, main)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </TableScroll>
        <div className="flex min-w-0 flex-col gap-5">
          <SideCard title={W.worthOf}>
            <p className="font-display text-[28px] leading-tight font-bold tabular-nums">
              {show.money(t.worth_minor, main)}
            </p>
            <dl className="mt-3 grid gap-y-2.5 border-t border-border pt-3">
              {facts.map(([label, value]) =>
                value ? (
                  <div key={label} className="flex justify-between gap-4">
                    <dt className="text-muted">{label}</dt>
                    <dd className="min-w-0 text-right break-words">{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
            <p className="mt-2 flex flex-wrap gap-x-5">
              {source ? (
                <Link className={link} href={source}>
                  {W.openSource}
                </Link>
              ) : null}
              {t.money_id ? (
                <Link className={link} href={`/transactions/${t.money_id}`}>
                  {W.openMoney}
                </Link>
              ) : null}
            </p>
          </SideCard>
          {office && t.state !== "undone" ? (
            <SideCard title={words.menu.more}>
              <div className="flex flex-wrap gap-2.5">
                <ConfirmAction
                  action={undoThing}
                  fields={{ id, back: ended ? "yes" : "no" }}
                  triggerLabel={ended ? W.back_ : W.undo}
                  triggerVariant="secondary"
                  title={ended ? W.backAsk : W.undoAsk}
                  description={ended ? W.backAbout : W.undoAbout}
                  confirmLabel={ended ? W.back_ : W.undo}
                  reasonLabel={W.why}
                  variant={ended ? "primary" : undefined}
                />
              </div>
            </SideCard>
          ) : null}
        </div>
      </div>
    </>
  );
}
