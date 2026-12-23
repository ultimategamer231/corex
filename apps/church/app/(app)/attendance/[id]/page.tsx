import { formatPhone } from "@corex/core/phone";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { todayIso } from "@corex/product/format";
import { rows, selectAll, selectIn } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { ScanLine, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { FormDialog } from "@/components/form-dialog";
import { Panel } from "@/components/panel";
import { ServiceFields } from "@/components/service-fields";
import { whoCame } from "@/lib/attendance";
import { getBranches } from "@/lib/branches";
import { clock, hour, longDay } from "@/lib/door";
import { getSettings } from "@/lib/org";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { followGuest } from "../../soul-winning/actions";
import { cancelService, officeUndo, removeGuest, saveService } from "../actions";

export const metadata: Metadata = { title: "Service" };

export default async function ServicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { supabase } = await requireRoles(OFFICE);
  const [{ id }, query, settings, branches] = await Promise.all([
    params,
    searchParams,
    getSettings(),
    getBranches(),
  ]);
  if (!z.uuid().safeParse(id).success) notFound();
  const page = pageFrom(query.page);
  const [service, list, guests] = await Promise.all([
    supabase.from("service_totals").select("*").eq("id", id).maybeSingle().then(rows),
    supabase
      .from("attendance")
      .select("member_id, checked_in_at, members(first_name, last_name, number, erased_at)")
      .eq("service_id", id)
      .order("checked_in_at", { ascending: false })
      .order("member_id")
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    selectAll((from, to) =>
      supabase
        .from("guests")
        .select(
          "id, name, phone, invited_by, wants_visit, wants_prayer, wants_membership, members(first_name, last_name)",
        )
        .eq("service_id", id)
        .order("came_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
  ]);
  if (!service) notFound();
  if (list.error && list.error.code !== "PGRST103") throw new Error(list.error.message);
  const members = list.data ?? [];
  // Whom somebody already calls or visits.
  const followed = new Set(
    (
      await selectIn(
        guests.map((g) => g.id),
        (group) => supabase.rpc("contact_list").select("id").in("id", group),
      )
    ).map((c) => c.id),
  );
  const date = service.service_date ?? "";
  const time = (service.starts_at ?? "").slice(0, 5);
  const empty = !service.members && !service.guests;
  const over = date <= todayIso(settings.timezone);
  const branch = branches.several ? branches.all.find((b) => b.id === service.branch_id) : null;
  return (
    <>
      <PageHeader
        title={service.name ?? "Service"}
        description={`${longDay(date)}, ${hour(time)}${branch ? `, ${branch.name}` : ""}${
          over && !empty
            ? `. ${whoCame({ members: service.members ?? 0, guests: service.guests ?? 0 })}.`
            : ""
        }`}
        actions={
          <>
            {empty ? (
              <ConfirmAction
                action={cancelService}
                fields={{ service: id }}
                triggerLabel={over ? "It was not held" : "It will not be held"}
                triggerSize="md"
                title={`Take ${service.name} off the list?`}
                description="Nobody was checked in. It does not count for anybody."
                confirmLabel="Take it off"
              />
            ) : null}
            <FormDialog
              trigger="Edit"
              title={`Edit ${service.name}`}
              description="The day stays, because people were checked in for it."
              action={saveService}
            >
              <input type="hidden" name="branch" value={service.branch_id ?? ""} />
              <ServiceFields
                id={id}
                name={service.name ?? ""}
                time={time}
                main={service.is_main ?? true}
                date={{ value: date, fixed: true }}
              />
            </FormDialog>
            {over ? (
              <Link href={`/door?service=${id}`} className={buttonVariants({ variant: "accent" })}>
                <ScanLine aria-hidden="true" />
                Check people in
              </Link>
            ) : null}
          </>
        }
      />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel title={`Members (${(service.members ?? 0).toLocaleString("en-US")})`}>
          {members.length === 0 ? (
            <EmptyState
              icon={<Users />}
              title="Nobody checked in"
              description="Members appear here as they are checked in."
            />
          ) : (
            <ul className="flex flex-col divide-y divide-border-subtle">
              {members.map((a) => {
                const m = a.members;
                const name = m ? `${m.first_name} ${m.last_name}` : "Member of another branch";
                return (
                  <li key={a.member_id} className="flex items-center justify-between gap-3 py-1.5">
                    <div className="min-w-0">
                      {m && !m.erased_at ? (
                        <Link
                          href={`/members/${a.member_id}`}
                          className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
                        >
                          {name}
                        </Link>
                      ) : (
                        <p className="flex min-h-11 items-center font-semibold">{name}</p>
                      )}
                      <p className="-mt-2 text-sm text-ink-soft">
                        {clock(a.checked_in_at, settings.timezone)}
                      </p>
                    </div>
                    <ConfirmAction
                      action={officeUndo}
                      fields={{ service: id, member: a.member_id }}
                      triggerLabel={
                        <>
                          Remove<span className="sr-only"> {name}</span>
                        </>
                      }
                      title={`Was ${name} not there?`}
                      description="They are taken off this service only."
                      confirmLabel="Take off"
                    />
                  </li>
                );
              })}
            </ul>
          )}
          <Pagination
            page={page}
            total={list.count ?? service.members ?? 0}
            hrefFor={(p) => `/attendance/${id}${p > 1 ? `?page=${p}` : ""}`}
            className="mt-4"
          />
        </Panel>
        <Panel title={`Guests (${guests.length.toLocaleString("en-US")})`}>
          {guests.length === 0 ? (
            <p className="text-[15px] text-muted">No guests written down.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border-subtle">
              {guests.map((g) => {
                const inviter = g.members
                  ? `${g.members.first_name} ${g.members.last_name}`
                  : g.invited_by;
                return (
                  <li key={g.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="flex min-w-0 flex-col gap-1">
                      <p className="font-semibold break-words">{g.name}</p>
                      <p className="flex flex-wrap items-center gap-x-3 text-sm text-ink-soft">
                        {g.phone ? (
                          <a
                            href={`tel:${g.phone}`}
                            className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
                          >
                            {formatPhone(g.phone)}
                          </a>
                        ) : (
                          <span>No phone number</span>
                        )}
                        {inviter ? <span>Invited by {inviter}</span> : null}
                      </p>
                      <p className="flex flex-wrap gap-1.5">
                        {g.wants_visit ? <Badge variant="brand">Call or visit</Badge> : null}
                        {g.wants_prayer ? <Badge variant="brand">Prayer</Badge> : null}
                        {g.wants_membership ? <Badge variant="brand">Membership</Badge> : null}
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      {followed.has(g.id) ? (
                        <Link
                          href={`/soul-winning/${g.id}`}
                          className="inline-flex min-h-11 items-center px-2 font-semibold text-primary underline underline-offset-4"
                        >
                          In follow-up<span className="sr-only">: {g.name}</span>
                        </Link>
                      ) : (
                        <ConfirmAction
                          action={followGuest}
                          fields={{ guest: g.id }}
                          triggerLabel={
                            <>
                              Follow up<span className="sr-only"> {g.name}</span>
                            </>
                          }
                          title={`Follow up ${g.name}?`}
                          description="They go on the soul-winning list, where you choose who calls or visits."
                          confirmLabel="Follow up"
                          variant="primary"
                        />
                      )}
                      <ConfirmAction
                        action={removeGuest}
                        fields={{ guest: g.id }}
                        triggerLabel={
                          <>
                            Remove<span className="sr-only"> {g.name}</span>
                          </>
                        }
                        title={`Remove ${g.name}?`}
                        description="For a guest who was written down twice or by mistake."
                        confirmLabel="Remove"
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
