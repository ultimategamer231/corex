import { formatDateTime } from "@corex/core/dates";
import { date, longDay, personName, todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, Pagination, pageFrom } from "@corex/ui/components/pagination";
import { TabLinks } from "@corex/ui/components/tab-links";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { FlaskConical, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { LabBadge, ResultHistory } from "@/components/lab-result";
import { ResultForm } from "@/components/result-form";
import { ScanCard } from "@/components/scan-card";
import { ageText, dayBounds, loadClinicians, SEX, shortName } from "@/lib/clinic";
import { getFeatures, requireFeature } from "@/lib/feature-state";
import { maxAttachmentBytes } from "@/lib/files";
import { FIELD_COLUMNS, labList, type LabRow, loadResults } from "@/lib/lab";
import { getSettings } from "@/lib/org";
import { searchTerm } from "@/lib/patients";
import { CLINICIAN, LAB, LAB_VIEW } from "@/lib/roles";
import { memberHas, requireRoles, type Session } from "@/lib/session";
import { addResultFile, markRead, setSample } from "./actions";

export const metadata: Metadata = { title: "Lab tests" };

type Tab = "todo" | "sent" | "new" | "all";
type Props = {
  searchParams: Promise<{ tab?: string; q?: string; open?: string; page?: string }>;
};

const LABEL: Record<Tab, string> = {
  todo: "To do",
  sent: "Results sent today",
  new: "New results",
  all: "All tests",
};
const EMPTY: Record<Tab, string> = {
  todo: "Nothing waits for the lab. New tests appear here.",
  sent: "No result was sent today yet.",
  new: "You have read every result.",
  all: "No test was asked for yet.",
};

const link = "inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline";

const factsOf = (t: LabRow, today: string) =>
  [t.sex ? SEX[t.sex as keyof typeof SEX] : null, ageText(t.date_of_birth, today)]
    .filter(Boolean)
    .join(", ");

/** The lab's list and results; for a doctor, the results that came back. */
export default async function LabPage({ searchParams }: Props) {
  const session = await requireRoles(LAB_VIEW);
  const { supabase, member } = session;
  await requireFeature("lab_tests");
  const [{ timezone }, { on }] = await Promise.all([getSettings(), getFeatures()]);
  const today = todayIso(timezone);
  const lab = memberHas(member, LAB);
  const tabs: Tab[] = [
    ...(lab ? (["todo", "sent"] as const) : []),
    ...(memberHas(member, CLINICIAN) ? (["new"] as const) : []),
    "all",
  ];
  const params = await searchParams;
  const tab = tabs.find((t) => t === params.tab) ?? tabs[0] ?? "all";
  const q = searchTerm(params.q);
  const page = pageFrom(params.page);
  const since = dayBounds(today, timezone).start;
  const load = (name: Tab, from: number, size: number) =>
    labList(supabase, {
      p_list: name,
      p_since: since,
      p_offset: from,
      p_limit: size,
      ...(name === "all" && q ? { p_search: q } : {}),
    });
  const [list, ...firsts] = await Promise.all([
    load(tab, (page - 1) * PAGE_SIZE, PAGE_SIZE),
    ...tabs.map((t) => (t === "all" || t === tab ? [] : load(t, 0, 1))),
  ]);
  const total = Number(list[0]?.total ?? 0);
  const countOf = (t: Tab) =>
    t === tab ? total : Number(firsts[tabs.indexOf(t)]?.[0]?.total ?? 0);
  const href = (values: Record<string, string>) =>
    `/lab?${new URLSearchParams({ tab, ...(q ? { q } : {}), ...(page > 1 ? { page: String(page) } : {}), ...values })}`;

  // The chosen test is in the address: the list refreshes while somebody types a result, and
  // the form must never jump to another patient.
  if (!isUuid(params.open) && list[0]) redirect(href({ open: list[0].id }));
  const open = isUuid(params.open)
    ? (list.find((t) => t.id === params.open) ??
      (await labList(supabase, { p_request_id: params.open }))[0])
    : undefined;

  return (
    <>
      <PageHeader
        title="Lab tests"
        description={longDay(today)}
        actions={
          <div className="flex flex-wrap gap-2">
            {lab ? (
              <Link className={buttonVariants({ variant: "secondary" })} href="/lab/tests">
                Tests and normal values
              </Link>
            ) : null}
            {on.has("patient_cards") ? <ScanCard to="lab" /> : null}
          </div>
        }
      />
      <AutoRefresh />
      <TabLinks
        label="Lab tests"
        className="mb-6"
        tabs={tabs.map((t) => ({
          href: `/lab?tab=${t}`,
          label: t !== "all" && countOf(t) ? `${LABEL[t]} (${countOf(t)})` : LABEL[t],
          active: t === tab,
        }))}
      />
      {tab === "all" ? (
        <form role="search" className="mb-5 flex max-w-xl gap-2" action="/lab">
          <input type="hidden" name="tab" value="all" />
          <Input
            type="search"
            name="q"
            defaultValue={q}
            aria-label="Find a test by patient, number or test"
            placeholder="Patient, number or test"
          />
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </form>
      ) : null}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {list.length === 0 ? (
            <EmptyState
              icon={<FlaskConical />}
              title={q ? "No test found" : "Nothing here"}
              description={q ? "Try the patient number, or a part of the name." : EMPTY[tab]}
            />
          ) : (
            <TableScroll label={LABEL[tab]}>
              <Table>
                <thead>
                  <tr>
                    <Th>Patient</Th>
                    <Th>Test</Th>
                    <Th>Asked by</Th>
                    <Th className="max-sm:hidden">Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((t) => (
                    <tr key={t.id} className={cn(t.id === open?.id && "bg-tint")}>
                      <Td>
                        <Link
                          className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                          href={`${href({ open: t.id })}#test`}
                          aria-current={t.id === open?.id ? "true" : undefined}
                        >
                          {personName(t)}
                        </Link>
                        <p className="text-sm whitespace-nowrap text-muted">{factsOf(t, today)}</p>
                      </Td>
                      <Td className="font-semibold">
                        {t.test_name}
                        {/* On a phone the last column is out of sight. */}
                        <span className="mt-1 block sm:hidden">
                          <LabBadge test={t} />
                        </span>
                      </Td>
                      <Td>
                        <p className="whitespace-nowrap">{shortName(t.doctor_name ?? "Doctor")}</p>
                        <p className="text-sm whitespace-nowrap text-muted">
                          {formatDateTime(t.asked_at, timezone)}
                        </p>
                      </Td>
                      <Td className="max-sm:hidden">
                        <LabBadge test={t} />
                        {t.state === "in_lab" ? (
                          <p className="mt-1 text-sm whitespace-nowrap text-muted">Sample taken</p>
                        ) : null}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </TableScroll>
          )}
          <Pagination
            page={page}
            total={total}
            hrefFor={(n) =>
              `/lab?${new URLSearchParams({ tab, ...(q ? { q } : {}), page: String(n) })}`
            }
          />
          {lab ? (
            <p className="flex gap-3 rounded-xl bg-surface-muted p-4 text-[15px] text-ink-soft">
              <Lock aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
              The lab sees the test, the patient&apos;s age and sex. It does not see the
              doctor&apos;s notes.
            </p>
          ) : null}
        </div>
        {open ? (
          <Detail key={open.id} test={open} session={session} timezone={timezone} today={today} />
        ) : null}
      </div>
    </>
  );
}

async function Detail({
  test,
  session: { supabase, member },
  timezone,
  today,
}: {
  test: LabRow;
  session: Session;
  timezone: string;
  today: string;
}) {
  const lab = memberHas(member, LAB);
  const clinician = memberHas(member, CLINICIAN);
  const [results, fields, doctors] = await Promise.all([
    loadResults(supabase, [test.id]).then((m) => m.get(test.id) ?? []),
    lab
      ? supabase
          .from("lab_fields")
          .select(FIELD_COLUMNS)
          .eq("service_id", test.service_id)
          .order("position")
          .then(rows)
      : Promise.resolve([]),
    loadClinicians(supabase),
  ]);
  const last = results[0];
  if (last && clinician) {
    const logged = await supabase.rpc("log_view", {
      p_table_name: "lab_results",
      p_record_id: last.id,
    });
    if (logged.error) throw new Error(logged.error.message);
  }
  const files = results.length
    ? await supabase
        .from("files")
        .select("id, mime_type, created_at")
        .eq("owner_table", "lab_results")
        .in(
          "owner_id",
          results.map((r) => r.id),
        )
        .order("created_at")
        .then(rows)
    : [];
  const doctor = shortName(test.doctor_name ?? "Doctor");
  // The results of a doctor who left are read by a colleague.
  const mine =
    clinician &&
    (test.doctor_id === member.userId || !doctors.some((d) => d.id === test.doctor_id));
  const form = {
    requestId: test.id,
    fields,
    person: { sex: test.sex, date_of_birth: test.date_of_birth },
    askedAt: test.asked_at,
    doctor,
    maxMb: maxAttachmentBytes() / 1_000_000,
  };
  return (
    <section
      id="test"
      aria-labelledby="test-title"
      className="flex scroll-mt-24 flex-col gap-4 rounded-xl border border-border bg-background p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="test-title" className="font-display text-xl font-bold">
            {test.test_name}
          </h2>
          <p className="font-semibold">{personName(test)}</p>
          <p className="text-[15px] text-muted">
            {[test.patient_number, factsOf(test, today)].filter(Boolean).join(", ")}
          </p>
          <p className="text-[15px] text-muted">
            Asked by {doctor}, {formatDateTime(test.asked_at, timezone)}
          </p>
        </div>
        <LabBadge test={test} />
      </div>
      {test.note ? (
        <p className="rounded-lg bg-surface-muted px-4 py-3 whitespace-pre-line">
          <span className="font-semibold">From the doctor:</span> {test.note}
        </p>
      ) : null}
      {test.state === "stopped" ? (
        <p className="text-muted">This test was taken off, or the money was given back.</p>
      ) : null}
      {last ? <ResultHistory results={results} timezone={timezone} /> : null}
      {files.length ? (
        <ul className="flex flex-col">
          {files.map((f) => (
            <li key={f.id}>
              <a
                className={link}
                href={`/lab/${test.id}/files/${f.id}`}
                target="_blank"
                rel="noreferrer"
              >
                {f.mime_type === "application/pdf" ? "PDF" : "Photo"} from{" "}
                {date(f.created_at, timezone)}
                <span className="sr-only"> (opens a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {last ? (
        <div className="flex flex-wrap gap-2">
          {mine && !last.read_at ? (
            <ActionForm action={markRead}>
              <input type="hidden" name="id" value={last.id} />
              <SubmitButton>Mark as read</SubmitButton>
            </ActionForm>
          ) : null}
          <a
            className={buttonVariants({ variant: "secondary" })}
            href={`/lab/${test.id}/print`}
            target="_blank"
            rel="noreferrer"
          >
            Print the result
            <span className="sr-only"> (opens a new tab)</span>
          </a>
          {clinician ? (
            <Link
              className={buttonVariants({ variant: "secondary" })}
              href={`/encounters/${test.encounter_id}`}
            >
              Open the visit
            </Link>
          ) : null}
        </div>
      ) : null}
      {!lab || test.state === "stopped" ? (
        last || test.state === "stopped" ? null : (
          <p className="text-muted">The lab has not sent a result yet.</p>
        )
      ) : last ? (
        <>
          <details className="border-t border-border pt-2">
            <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
              Correct this result
            </summary>
            <div className="pt-2">
              <ResultForm
                key={last.id}
                {...form}
                sent={{
                  version: last.version,
                  note: last.note,
                  values: Object.fromEntries(last.findings.map((f) => [f.name, f.value])),
                }}
              />
            </div>
          </details>
          <details className="border-t border-border pt-2">
            <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
              Add a photo or PDF
            </summary>
            <ActionForm action={addResultFile} aria-label="Add a photo or PDF" className="pt-2">
              <input type="hidden" name="result_id" value={last.id} />
              <FormField
                name="file"
                label="Photo or PDF"
                hint={`PDF, JPG or PNG, up to ${form.maxMb} MB.`}
                required
              >
                <Input type="file" accept="application/pdf,image/jpeg,image/png" />
              </FormField>
              <div>
                <SubmitButton variant="secondary" pendingLabel="Uploading...">
                  Add
                </SubmitButton>
              </div>
            </ActionForm>
          </details>
        </>
      ) : (
        <>
          {test.paid || test.urgent ? null : (
            <p className="rounded-lg bg-warning-subtle px-4 py-3 text-[15px] font-semibold text-warning">
              Not paid yet. Ask the patient to go to the cashier first.
            </p>
          )}
          <ActionForm action={setSample} className="flex-row flex-wrap items-center gap-3">
            <input type="hidden" name="id" value={test.id} />
            <input type="hidden" name="taken" value={test.sample_at ? "false" : "true"} />
            {test.sample_at ? (
              <Badge variant="brand">Sample taken {formatDateTime(test.sample_at, timezone)}</Badge>
            ) : null}
            <SubmitButton variant="secondary" size="sm">
              {test.sample_at ? "Not taken after all" : "Sample taken"}
            </SubmitButton>
          </ActionForm>
          <ResultForm key={test.id} {...form} />
        </>
      )}
    </section>
  );
}
