import { Alert } from "@corex/ui/components/alert";
import { Textarea } from "@corex/ui/components/textarea";
import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Check, LockOpen, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { declineToOpen, openMonth } from "@/app/(app)/closing/actions";
import { ActionForm, ConfirmAction, FormField, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/card";
import { PasswordField } from "@/components/closing/year";
import { PageHeader } from "@/components/page-head";
import { State } from "@/components/state";
import { localDay } from "@/lib/bank/data";
import { getShow } from "@/lib/business";
import { loadClosingWork, monthFrom, monthHref } from "@/lib/closing";
import { getSettings } from "@/lib/org";
import { monthEnd } from "@/lib/report/period";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { periodName } from "@/lib/taxes";
import { words } from "@/words";

const W = words.closing;
export const metadata: Metadata = { title: W.openAgain };
type Props = { params: Promise<{ month: string }> };

/** Opening a closed month again: only the Owner, and never without the simpler way (FIN-34, FIN-35). */
export default async function OpenMonthPage({ params }: Props) {
  const { supabase, member } = await requireRoles(MANAGER);
  const [{ month: asked }, show, settings, work] = await Promise.all([
    params,
    getShow(),
    getSettings(),
    loadClosingWork(),
  ]);
  const month = monthFrom(asked);
  if (!month) notFound();
  if (!member.roles.includes("owner") || work?.can_open !== month) redirect(monthHref(month));
  const request = work.requests.find((r) => r.month === month);
  const today = todayIso(settings.timezone);
  const [closed, filed] = await Promise.all([
    supabase.from("months").select("closed_at").eq("month", month).maybeSingle().then(rows),
    supabase
      .from("tax_returns")
      .select("from_date, to_date")
      .neq("status", "void")
      .lte("from_date", monthEnd(month))
      .gte("to_date", month)
      .order("to_date", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(rows),
  ]);
  const name = show.month(month);
  const short = show.monthName(month);
  const now = show.monthName(today);
  const closedOn = closed?.closed_at ? show.day(await localDay(closed.closed_at)) : "";
  // Three whole days, as the database counts them.
  const last = new Date(Date.parse(today) + 3 * 86_400_000).toISOString().slice(0, 10);
  return (
    <>
      <PageHeader
        title={W.openTitle(name)}
        sign={<State look="wrong">{W.ownerOnly}</State>}
        description={
          request
            ? W.whoAsked(request.name, show.day(await localDay(request.at)), closedOn)
            : W.closedOn(closedOn)
        }
        back={{ href: monthHref(month), label: name }}
      />
      <div className="grid max-w-6xl items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {request ? (
            <Card aria-labelledby="why" className="p-4 sm:p-6">
              <h2 id="why" className="font-display text-[19px] font-bold">
                {W.whyAsks(request.name)}
              </h2>
              <p className="mt-1.5 text-[17px]">{`“${request.reason}”`}</p>
            </Card>
          ) : null}
          <section className="flex gap-3 rounded-xl border border-primary/30 bg-tint p-4 sm:p-6">
            <Check className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <h2 className="font-semibold">{W.simpler}</h2>
              <p className="mt-0.5">{W.simplerAbout(now, short)}</p>
              {request ? (
                <ActionForm action={declineToOpen} aria-label={W.simpler} className="mt-3">
                  <input type="hidden" name="id" value={request.id} />
                  <input type="hidden" name="month" value={month} />
                  <input type="hidden" name="reason" value={W.simplerAnswer(now)} />
                  <div>
                    <SubmitButton>{W.simplerDo(now)}</SubmitButton>
                  </div>
                </ActionForm>
              ) : null}
            </div>
          </section>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          {filed ? (
            <Alert tone="danger" role="status" className="flex gap-3">
              <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-bold">
                  {W.taxFiled(periodName(filed.from_date, filed.to_date, show))}
                </p>
                <p>{W.taxFiledAbout}</p>
              </div>
            </Alert>
          ) : null}
          <Card aria-labelledby="anyway" className="p-4 sm:p-6">
            <h2 id="anyway" className="font-display text-[19px] font-bold">
              {W.anyway}
            </h2>
            <ul className="mt-2 mb-4 list-disc space-y-1.5 pl-5">
              {W.rules(short, `${show.longDay(last)}, 23:59`).map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
            <ActionForm action={openMonth} aria-label={W.openTitle(name)}>
              <input type="hidden" name="month" value={month} />
              <FormField name="reason" label={W.reason} required>
                <Textarea rows={2} maxLength={500} defaultValue={request?.reason} />
              </FormField>
              <PasswordField />
              <SubmitButton variant="danger" size="lg" pendingLabel={W.opening} className="w-full">
                <LockOpen className="size-[18px]" aria-hidden="true" />
                {W.openFor(short)}
              </SubmitButton>
            </ActionForm>
            {request ? (
              <div className="mt-3 [&>button]:w-full">
                <ConfirmAction
                  action={declineToOpen}
                  fields={{ id: request.id, month }}
                  triggerLabel={W.sayNo}
                  triggerSize="lg"
                  title={W.sayNoTitle(request.name)}
                  description={W.sayNoAbout}
                  reasonLabel={W.answer}
                  reasonRequired={false}
                  confirmLabel={W.sayNo}
                />
              </div>
            ) : null}
          </Card>
        </div>
      </div>
    </>
  );
}
