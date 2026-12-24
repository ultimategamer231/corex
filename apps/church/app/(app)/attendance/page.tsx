import { ConfirmAction } from "@corex/product/components/confirm-action";
import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { BarSeries } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { CalendarCheck, Plus, ScanLine } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { FormDialog } from "@/components/form-dialog";
import { Panel } from "@/components/panel";
import { ServiceFields } from "@/components/service-fields";
import { count, lastServiceDays, PEOPLE, serviceBars } from "@/lib/attendance";
import { getBranches } from "@/lib/branches";
import { hour, longDay, shortDay, WEEKDAYS } from "@/lib/door";
import { getSettings } from "@/lib/org";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { saveService, saveServiceTime } from "./actions";

export const metadata: Metadata = { title: "Attendance" };

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { supabase } = await requireRoles(OFFICE);
  const [settings, branches, params] = await Promise.all([
    getSettings(),
    getBranches(),
    searchParams,
  ]);
  const today = todayIso(settings.timezone);
  const page = pageFrom(params.page);
  const branch = branches.current?.id ?? null;
  let held = supabase
    .from("service_totals")
    .select("*", { count: "exact" })
    .lte("service_date", today)
    .order("service_date", { ascending: false })
    .order("starts_at", { ascending: false })
    .order("id")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  let coming = supabase
    .from("service_totals")
    .select("id, name, service_date, starts_at")
    .gt("service_date", today)
    .order("service_date")
    .order("starts_at")
    .order("id")
    .limit(5);
  let weekly = supabase
    .from("service_times")
    .select("id, name, weekday, starts_at, is_main, branch_id")
    .eq("active", true)
    .order("weekday")
    .order("starts_at")
    .order("id");
  if (branch) {
    held = held.eq("branch_id", branch);
    coming = coming.eq("branch_id", branch);
    weekly = weekly.eq("branch_id", branch);
  }
  const [list, next, times, days] = await Promise.all([
    held,
    coming.then(rows),
    weekly.then(rows),
    lastServiceDays(supabase, branch),
  ]);
  if (list.error && list.error.code !== "PGRST103") throw new Error(list.error.message);
  const services = list.data ?? [];
  const showBranch = branches.several && !branches.current;
  const branchName = (id: string | null) => branches.all.find((b) => b.id === id)?.name ?? "";
  const total = (s: { members: number | null; guests: number | null }) =>
    (s.members ?? 0) + (s.guests ?? 0);
  return (
    <>
      <PageHeader
        title="Attendance"
        description="Who came, service by service."
        actions={
          <>
            <FormDialog
              trigger={
                <>
                  <Plus aria-hidden="true" />
                  Add a service
                </>
              }
              title="Add a service"
              description="One that is held once, or one of the past that was written on paper."
              action={saveService}
            >
              <ServiceFields
                id={randomUUID()}
                time="09:00"
                main={false}
                date={{ value: today, fixed: false }}
                branches={branches}
              />
            </FormDialog>
            <Link href="/door" className={buttonVariants({ variant: "accent" })}>
              <ScanLine aria-hidden="true" />
              Check people in
            </Link>
          </>
        }
      />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {days.length > 1 ? (
            <BarSeries
              id="last-services"
              title="People at the main service"
              caption={`Last ${days.length} times`}
              bars={serviceBars(days)}
              parts={PEOPLE}
              unit="People"
            />
          ) : null}
          {services.length === 0 ? (
            <EmptyState
              icon={<CalendarCheck />}
              title="No service recorded yet"
              description="The first one appears here after people are checked in at the door."
            />
          ) : (
            <>
              <TableScroll label="Services" className="hidden md:block">
                <Table>
                  <thead>
                    <tr>
                      <Th>Service</Th>
                      {showBranch ? <Th>Branch</Th> : null}
                      <Th className="text-right">Members</Th>
                      <Th className="text-right">Guests</Th>
                      <Th className="text-right">Together</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {services.map((s) => (
                      <tr key={s.id}>
                        <Td>
                          <Link
                            href={`/attendance/${s.id}`}
                            className="inline-flex min-h-11 items-center py-2 font-semibold text-primary underline-offset-4 hover:underline"
                          >
                            {s.name}
                          </Link>
                          <p className="-mt-2 text-sm whitespace-nowrap text-muted">
                            {longDay(s.service_date ?? "")}
                          </p>
                        </Td>
                        {showBranch ? <Td>{branchName(s.branch_id)}</Td> : null}
                        <Td className="text-right tabular-nums">{s.members}</Td>
                        <Td className="text-right tabular-nums">{s.guests}</Td>
                        <Td className="text-right font-semibold tabular-nums">{total(s)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableScroll>
              <CardList label="Services">
                {services.map((s) => (
                  <CardListItem
                    key={s.id}
                    title={
                      <Link
                        href={`/attendance/${s.id}`}
                        className="inline-flex min-h-11 items-center font-semibold text-primary"
                      >
                        {s.name}
                      </Link>
                    }
                    badge={<span className="text-lg font-bold tabular-nums">{total(s)}</span>}
                  >
                    <span>{shortDay(s.service_date ?? "")}</span>
                    {showBranch ? <span>{branchName(s.branch_id)}</span> : null}
                    <span>{count(s.members ?? 0, "member", "members")}</span>
                    <span>{count(s.guests ?? 0, "guest", "guests")}</span>
                  </CardListItem>
                ))}
              </CardList>
              <Pagination
                page={page}
                total={list.count ?? 0}
                hrefFor={(p) => (p > 1 ? `/attendance?page=${p}` : "/attendance")}
              />
            </>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Panel
            title="Every week"
            actions={
              <FormDialog
                trigger="Add"
                size="sm"
                title="Add a weekly service"
                description="It appears at the door by itself, every week."
                action={saveServiceTime}
              >
                <ServiceFields
                  id={randomUUID()}
                  time="18:00"
                  main={false}
                  weekday={3}
                  branches={branches}
                />
              </FormDialog>
            }
          >
            {times.length === 0 ? (
              <p className="text-[15px] text-muted">No weekly service yet.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border-subtle">
                {times.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-2 py-2">
                    <div className="min-w-0 flex-1 basis-40">
                      <p className="font-semibold break-words">{t.name}</p>
                      <p className="text-sm text-ink-soft">
                        {WEEKDAYS[t.weekday]}s, {hour(t.starts_at)}
                        {showBranch ? `, ${branchName(t.branch_id)}` : ""}
                      </p>
                    </div>
                    <FormDialog
                      trigger={
                        <>
                          Edit<span className="sr-only"> {t.name}</span>
                        </>
                      }
                      size="sm"
                      title={`Edit ${t.name}`}
                      description="Services already held stay as they are."
                      action={saveServiceTime}
                    >
                      <input type="hidden" name="branch" value={t.branch_id} />
                      <ServiceFields
                        id={t.id}
                        name={t.name}
                        time={t.starts_at.slice(0, 5)}
                        main={t.is_main}
                        weekday={t.weekday}
                      />
                    </FormDialog>
                    <ConfirmAction
                      action={saveServiceTime}
                      fields={{
                        id: t.id,
                        branch: t.branch_id,
                        name: t.name,
                        weekday: String(t.weekday),
                        time: t.starts_at.slice(0, 5),
                        main: String(t.is_main),
                        stop: "true",
                      }}
                      triggerLabel={
                        <>
                          Stop<span className="sr-only"> {t.name}</span>
                        </>
                      }
                      title={`Stop ${t.name}?`}
                      description="It no longer appears at the door. Services already held stay."
                      confirmLabel="Stop it"
                    />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {next.length > 0 ? (
            <Panel title="Coming up">
              <ul className="flex flex-col divide-y divide-border-subtle">
                {next.map((s) => (
                  <li key={s.id}>
                    <Link
                      href={`/attendance/${s.id}`}
                      className="flex min-h-12 items-center justify-between gap-3 text-[15px]"
                    >
                      <span className="min-w-0 font-semibold text-primary">{s.name}</span>
                      <span className="shrink-0 text-ink-soft">
                        {shortDay(s.service_date ?? "")}, {hour(s.starts_at ?? "")}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}
