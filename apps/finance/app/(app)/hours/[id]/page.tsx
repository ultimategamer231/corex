import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { approveHours, dropHours } from "@/app/(app)/hours/actions";
import { ConfirmAction } from "@/components/action-form";
import { HoursForm } from "@/components/hours/form";
import { HoursSign } from "@/components/hours/table";
import { SendBack } from "@/components/hours/waiting";
import { PageHeader } from "@/components/page-head";
import { PartNote } from "@/components/part-note";
import { OnePress, SideCard } from "@/components/selling/side";
import { getShow } from "@/lib/business";
import { momentText } from "@/lib/closing";
import { timeText, typedTime } from "@/lib/hours";
import { hoursAccess } from "@/lib/hours-access";
import { HOURS_FIELDS } from "@/lib/hours-data";
import { loadLabels } from "@/lib/labels";
import { getSettings } from "@/lib/org";
import { getSession } from "@/lib/session";
import { words } from "@/words";

const W = words.hours;
export const metadata: Metadata = { title: W.title };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> };
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px] hover:decoration-2";

/** One entry of hours: to read, to correct, to approve or to send back (FIN-104). */
export default async function HoursEntryPage({ params, searchParams }: Props) {
  const { supabase, member } = await getSession();
  const [{ id }, { done }, access] = await Promise.all([
    params,
    searchParams,
    hoursAccess(supabase, member.roles),
  ]);
  if (access.state === "off" || !isUuid(id)) notFound();
  const h = await supabase.from("hours").select(HOURS_FIELDS).eq("id", id).maybeSingle().then(rows);
  if (!h) notFound();
  const [show, settings, { projects }] = await Promise.all([
    getShow(),
    getSettings(),
    loadLabels(supabase, [h.project_id]),
  ]);
  const owner = member.roles.includes("owner");
  const answers = access.office && (owner || h.employee_id !== access.me);
  const used = h.payslip_id !== null || h.invoice_id !== null;
  const changes = access.writes && !used && (h.state !== "approved" || answers);
  const who = access.names.get(h.employee_id) ?? "";
  const answered =
    h.answered_at && h.answered_name
      ? (h.state === "sent_back" ? W.sentBackBy : W.approvedBy)(
          h.answered_name,
          await momentText(h.answered_at, show),
        )
      : null;
  const facts: [string, React.ReactNode][] = [
    [W.person, who],
    [W.day, show.day(h.worked_on)],
    [W.time, timeText(h.minutes)],
    [
      W.project,
      h.project_id && access.all ? (
        <Link className={link} href={`/projects/${h.project_id}`}>
          {h.projects?.name}
        </Link>
      ) : (
        h.projects?.name
      ),
    ],
    [W.note, h.note],
  ];
  return (
    <>
      <PageHeader
        title={`${who}, ${show.day(h.worked_on)}`}
        back={{ href: "/hours", label: W.title }}
        sign={<HoursSign state={h.state} />}
      />
      {access.state === "read" ? <PartNote part="hours" /> : null}
      {done === "saved" ? (
        <Alert tone="success" className="mb-5">
          {W.saved}
        </Alert>
      ) : null}
      {h.state === "sent_back" ? (
        <Alert tone="warning" className="mb-5">
          {[answered, h.answer].filter(Boolean).join(": ")}
        </Alert>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        {changes ? (
          <HoursForm
            key={h.request}
            id={id}
            people={
              access.people === null || access.people.some((p) => p.id === h.employee_id)
                ? access.people
                : [...access.people, { id: h.employee_id, name: who }]
            }
            projects={projects}
            today={todayIso(settings.timezone)}
            start={{
              employee: h.employee_id,
              date: h.worked_on,
              time: typedTime(h.minutes),
              project: h.project_id ?? "",
              billable: h.billable,
              note: h.note ?? "",
              seen: h.request,
            }}
          />
        ) : (
          <SideCard title={W.title}>
            <dl className="grid gap-y-2.5">
              {facts.map(([label, value]) =>
                value ? (
                  <div key={label} className="flex items-baseline justify-between gap-4">
                    <dt className="shrink-0 text-muted">{label}</dt>
                    <dd className="min-w-0 text-right break-words whitespace-pre-line">{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
          </SideCard>
        )}
        <div className="flex min-w-0 flex-col gap-5">
          <SideCard title={W.state}>
            <p>
              <HoursSign state={h.state} />
            </p>
            {answered && h.state === "approved" ? (
              <p className="mt-2 text-[15px] text-muted">{answered}</p>
            ) : null}
            {h.payslip_id ? <p className="mt-2">{W.paid}</p> : null}
            {h.invoice_id ? (
              access.all ? (
                <Link className={link} href={`/invoices/${h.invoice_id}`}>
                  {W.billed}
                </Link>
              ) : (
                <p className="mt-2">{W.billed}</p>
              )
            ) : h.billable ? (
              <p className="mt-2">{W.forCustomer}</p>
            ) : null}
            {answers && !used ? (
              <div className="mt-4 flex flex-wrap items-start gap-2.5">
                {h.state === "approved" ? null : (
                  <OnePress action={approveHours} fields={{ ids: id }}>
                    {W.approve}
                  </OnePress>
                )}
                {h.state === "sent_back" ? null : (
                  <SendBack id={id} named={`${who}, ${show.day(h.worked_on)}`} />
                )}
              </div>
            ) : access.office && h.state === "waiting" ? (
              <p className="mt-2 text-[15px] text-muted">{W.own}</p>
            ) : null}
          </SideCard>
          {access.writes && h.state !== "approved" ? (
            <SideCard title={words.menu.more}>
              <ConfirmAction
                action={dropHours}
                fields={{ id }}
                triggerLabel={W.remove}
                triggerVariant="secondary"
                title={W.removeAsk}
                description={W.removeAbout}
                confirmLabel={W.remove}
              />
            </SideCard>
          ) : null}
        </div>
      </div>
    </>
  );
}
