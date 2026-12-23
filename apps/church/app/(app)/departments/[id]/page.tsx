import { formatPhone } from "@corex/core/phone";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { Stat } from "@corex/ui/components/stat";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { CalendarCheck, Check, Minus, UserPlus, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type * as React from "react";
import { z } from "zod";
import { FormField } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import { MemberPicker } from "@/components/member-picker";
import { Panel } from "@/components/panel";
import { PrivateNote } from "@/components/private-note";
import { Tick } from "@/components/tick";
import { longDay, shortDay } from "@/lib/door";
import { getSettings } from "@/lib/org";
import { OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import {
  addToDepartment,
  closeDepartment,
  leaveDepartment,
  removeMeeting,
  saveDepartment,
  saveDepartmentAttendance,
  setHead,
} from "../actions";

export const metadata: Metadata = { title: "Department" };

export default async function DepartmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, member: me } = await requireRoles([...OFFICE, "dept_head"]);
  const office = memberHas(me, OFFICE);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [department, heads, people] = await Promise.all([
    supabase
      .from("departments")
      .select("id, name, meets")
      .eq("id", id)
      .eq("active", true)
      .maybeSingle()
      .then(rows),
    supabase.from("department_heads").select("user_id").eq("department_id", id).then(rows),
    supabase
      .from("memberships")
      .select("user_id, display_name, role, status")
      .order("display_name")
      .then(rows),
  ]);
  if (!department || (!office && !heads.some((h) => h.user_id === me.userId))) notFound();
  const [members, meetings, last, settings] = await Promise.all([
    supabase.rpc("department_roster", { p_department: id }).then(rows),
    supabase
      .from("department_meetings")
      .select("id, held_on, department_attendance(member_id)")
      .eq("department_id", id)
      .order("held_on", { ascending: false })
      .limit(4)
      .then(rows),
    supabase.rpc("department_last_service", { p_department: id }).then(rows),
    getSettings(),
  ]);
  const today = todayIso(settings.timezone);
  const held = meetings.map((m) => ({
    id: m.id,
    date: m.held_on,
    present: new Set(m.department_attendance.map((a) => a.member_id)),
  }));
  const here = (present: ReadonlySet<string>) => members.filter((m) => present.has(m.id)).length;
  const sunday = last[0];
  // Three times in a row: worth a call.
  const missing =
    held.length < 3
      ? []
      : members.filter((m) => held.slice(0, 3).every((h) => !h.present.has(m.id)));
  const name = (m: { first_name: string; last_name: string }) => `${m.first_name} ${m.last_name}`;
  const nameOf = (user: string) => people.find((p) => p.user_id === user)?.display_name;
  const leaders = heads.map((h) => ({ id: h.user_id, name: nameOf(h.user_id) ?? "Somebody" }));
  const candidates = people.filter(
    (p) =>
      p.role === "dept_head" &&
      p.status === "active" &&
      !heads.some((h) => h.user_id === p.user_id),
  );
  const actionsFor = (m: (typeof members)[number]) => (
    <div className="flex flex-wrap justify-end gap-2">
      <FormDialog
        trigger={
          <>
            Part<span className="sr-only"> of {name(m)}</span>
          </>
        }
        size="sm"
        title={`What ${m.first_name} does in ${department.name}`}
        description="For example Alto, or Door 2."
        action={addToDepartment}
      >
        <input type="hidden" name="department" value={id} />
        <input type="hidden" name="member" value={m.id} />
        <FormField name="part" label="Part">
          <Input defaultValue={m.part} maxLength={40} />
        </FormField>
      </FormDialog>
      <ConfirmAction
        action={leaveDepartment}
        fields={{ department: id, member: m.id }}
        triggerLabel={
          <>
            Remove<span className="sr-only"> {name(m)}</span>
          </>
        }
        title={`Take ${name(m)} out of ${department.name}?`}
        description="They stay a member of the church."
        confirmLabel="Take out"
      />
    </div>
  );
  return (
    <>
      <PageHeader
        title={department.name}
        description={[
          members.length === 1 ? "1 member" : `${members.length} members`,
          leaders.length > 0 ? `led by ${leaders.map((l) => l.name).join(", ")}` : null,
        ]
          .filter(Boolean)
          .join(", ")}
        actions={
          <>
            {members.length > 0 ? (
              <FormDialog
                trigger={
                  <>
                    <CalendarCheck aria-hidden="true" />
                    Take attendance
                  </>
                }
                variant="accent"
                title={`Who was there? ${department.name}`}
                description="Choosing a day that was saved before replaces it."
                action={saveDepartmentAttendance}
              >
                <input type="hidden" name="department" value={id} />
                <FormField name="on" label="Day" required>
                  <Input type="date" max={today} defaultValue={today} />
                </FormField>
                <fieldset className="max-h-[45dvh] overflow-y-auto rounded-lg border border-border px-4 py-1">
                  <legend className="sr-only">Members who were there</legend>
                  {members.map((m) => (
                    <Tick key={m.id} name="present" value={m.id} label={name(m)} />
                  ))}
                </fieldset>
              </FormDialog>
            ) : null}
            {office ? (
              <FormDialog
                trigger={
                  <>
                    <UserPlus aria-hidden="true" />
                    Add a member
                  </>
                }
                title={`Add somebody to ${department.name}`}
                description="They must be a member of the church already."
                action={addToDepartment}
              >
                <input type="hidden" name="department" value={id} />
                <MemberPicker name="member" label="Member" />
                <FormField name="part" label="What they do there" hint="For example Alto.">
                  <Input maxLength={40} />
                </FormField>
              </FormDialog>
            ) : null}
          </>
        }
      />
      {held.length > 0 || sunday ? (
        <div className="mb-5 grid gap-4 sm:grid-cols-3">
          {held[0] ? (
            <Stat
              label="Last time"
              value={`${here(held[0].present)} of ${members.length}`}
              detail={longDay(held[0].date)}
            />
          ) : null}
          {sunday ? (
            <Stat
              label="At the last service"
              value={`${here(new Set(sunday.present))} of ${members.length}`}
              detail={longDay(sunday.service_date)}
            />
          ) : null}
          {held.length >= 3 ? (
            <Stat
              label="Missing three times"
              value={missing.length}
              detail={
                missing.length === 0
                  ? "Everybody came lately"
                  : missing.map(name).slice(0, 3).join(", ")
              }
            />
          ) : null}
        </div>
      ) : null}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]">
        <div className="min-w-0">
          {members.length === 0 ? (
            <EmptyState
              icon={<Users />}
              title="Nobody here yet"
              description={
                office
                  ? "Add the first member of this department."
                  : "The secretary adds the members of your department."
              }
            />
          ) : (
            <>
              <TableScroll label={`Members of ${department.name}`} className="hidden md:block">
                <Table>
                  <thead>
                    <tr>
                      <Th>Name</Th>
                      <Th>Part</Th>
                      {held.length > 0 ? (
                        <Th>Last {held.length === 1 ? "time" : `${held.length} times`}</Th>
                      ) : null}
                      <Th>Phone</Th>
                      {office ? (
                        <Th>
                          <span className="sr-only">Actions</span>
                        </Th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => (
                      <tr key={m.id}>
                        <Td>
                          <div className="flex items-center gap-3">
                            <Initials name={name(m)} />
                            <MemberName id={m.id} office={office}>
                              {name(m)}
                            </MemberName>
                          </div>
                        </Td>
                        <Td>{m.part ?? <span className="text-muted">None</span>}</Td>
                        {held.length > 0 ? (
                          <Td>
                            <Came member={m.id} held={held} />
                          </Td>
                        ) : null}
                        <Td className="whitespace-nowrap">
                          <Call phone={m.phone} name={name(m)} />
                        </Td>
                        {office ? <Td>{actionsFor(m)}</Td> : null}
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableScroll>
              <CardList label={`Members of ${department.name}`}>
                {members.map((m) => (
                  <CardListItem
                    key={m.id}
                    title={
                      <MemberName id={m.id} office={office}>
                        {name(m)}
                      </MemberName>
                    }
                    badge={<Call phone={m.phone} name={name(m)} />}
                  >
                    {m.part ? <span>{m.part}</span> : null}
                    {held.length > 0 ? <Came member={m.id} held={held} /> : null}
                    {office ? <div className="w-full pb-2">{actionsFor(m)}</div> : null}
                  </CardListItem>
                ))}
              </CardList>
            </>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Panel
            title="Led by"
            actions={
              office && candidates.length > 0 ? (
                <FormDialog
                  trigger="Add"
                  size="sm"
                  title={`Who leads ${department.name}?`}
                  description="They see the members of this department, with phone numbers, and no giving."
                  action={setHead}
                >
                  <input type="hidden" name="department" value={id} />
                  <input type="hidden" name="on" value="true" />
                  <FormField name="user" label="Person" required>
                    <Select defaultValue="">
                      <option value="">Choose</option>
                      {candidates.map((p) => (
                        <option key={p.user_id} value={p.user_id}>
                          {p.display_name}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                </FormDialog>
              ) : undefined
            }
          >
            {leaders.length === 0 ? (
              <p className="text-[15px] text-muted">
                Nobody yet.
                {office && candidates.length === 0
                  ? " The pastor first adds a user with the role Department head."
                  : ""}
              </p>
            ) : (
              <ul className="flex flex-col divide-y divide-border-subtle">
                {leaders.map((l) => (
                  <li key={l.id} className="flex min-h-12 items-center justify-between gap-3">
                    <span className="font-semibold">{l.name}</span>
                    {office ? (
                      <ConfirmAction
                        action={setHead}
                        fields={{ department: id, user: l.id }}
                        triggerLabel={
                          <>
                            Remove<span className="sr-only"> {l.name} as head</span>
                          </>
                        }
                        title={`${l.name} no longer leads ${department.name}?`}
                        description="They stop seeing its members at once."
                        confirmLabel="Remove"
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel
            title="Meets"
            actions={
              office ? (
                <FormDialog
                  trigger={
                    <>
                      Edit<span className="sr-only"> {department.name}</span>
                    </>
                  }
                  size="sm"
                  title={`Edit ${department.name}`}
                  description="The name is shown wherever departments are."
                  action={saveDepartment}
                >
                  <input type="hidden" name="id" value={id} />
                  <FormField name="name" label="Name" required>
                    <Input defaultValue={department.name} maxLength={60} />
                  </FormField>
                  <FormField
                    name="meets"
                    label="When it meets"
                    hint="For example Thursdays, 5:00 pm."
                  >
                    <Input defaultValue={department.meets ?? ""} maxLength={80} />
                  </FormField>
                </FormDialog>
              ) : undefined
            }
          >
            <p className="text-[15px]">
              {department.meets ?? <span className="text-muted">Not written down yet.</span>}
            </p>
          </Panel>
          {held.length > 0 ? (
            <Panel title="Attendance taken">
              <ul className="flex flex-col divide-y divide-border-subtle">
                {held.map((h) => (
                  <li key={h.id} className="flex min-h-14 items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold">{shortDay(h.date)}</p>
                      <p className="text-sm text-ink-soft">{here(h.present)} there</p>
                    </div>
                    <ConfirmAction
                      action={removeMeeting}
                      fields={{ meeting: h.id }}
                      triggerLabel={
                        <>
                          Remove<span className="sr-only"> {shortDay(h.date)}</span>
                        </>
                      }
                      title={`Remove the attendance of ${shortDay(h.date)}?`}
                      description="For a day that was written down by mistake."
                      confirmLabel="Remove"
                    />
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          {office ? (
            <div>
              <ConfirmAction
                action={closeDepartment}
                fields={{ department: id }}
                triggerLabel="Close this department"
                title={`Close ${department.name}?`}
                description="It disappears from the lists and its head loses access. Its history stays."
                confirmLabel="Close it"
              />
            </div>
          ) : (
            <PrivateNote>You see your own members only, and no giving.</PrivateNote>
          )}
        </div>
      </div>
    </>
  );
}

/** One small mark per meeting, the oldest first, with the words for screen readers. */
function Came({
  member,
  held,
}: {
  member: string;
  held: { id: string; date: string; present: ReadonlySet<string> }[];
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {held.toReversed().map((h) => {
        const came = h.present.has(member);
        return (
          <span
            key={h.id}
            title={`${shortDay(h.date)}: ${came ? "there" : "not there"}`}
            className={cn(
              "inline-flex size-6 items-center justify-center rounded-full",
              came ? "bg-primary text-white" : "border border-border-strong text-muted",
            )}
          >
            {came ? (
              <Check aria-hidden="true" className="size-3.5" />
            ) : (
              <Minus aria-hidden="true" className="size-3.5" />
            )}
            <span className="sr-only">
              {shortDay(h.date)}: {came ? "there" : "not there"}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** A link for the office; department heads do not open whole records. */
function MemberName({
  id,
  office,
  children,
}: {
  id: string;
  office: boolean;
  children: React.ReactNode;
}) {
  if (!office)
    return <span className="inline-flex min-h-11 items-center font-semibold">{children}</span>;
  return (
    <Link
      href={`/members/${id}`}
      className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
    >
      {children}
    </Link>
  );
}

function Call({ phone, name }: { phone: string | null; name: string }) {
  if (!phone) return <span className="text-muted">None</span>;
  return (
    <a
      href={`tel:${phone}`}
      aria-label={`Call ${name}, ${formatPhone(phone)}`}
      className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
    >
      {formatPhone(phone)}
    </a>
  );
}
