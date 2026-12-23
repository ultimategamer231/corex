import { formatPhone } from "@corex/core/phone";
import { appAddress } from "@corex/product/address";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { QrCode } from "@corex/product/components/qr-code";
import { date, todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Card } from "@corex/ui/components/card";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { CalendarOff, Check, HandCoins, Minus, Pencil, QrCode as QrIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import type * as React from "react";
import { z } from "zod";
import { FormField } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import { MemberPagePanel, type PhoneRow } from "@/components/member-page-parts";
import { MemberPicker } from "@/components/member-picker";
import { MoveDialog, TakeBack, WaitingFor } from "@/components/moves";
import { Panel } from "@/components/panel";
import { PrivateNote } from "@/components/private-note";
import { SendPage } from "@/components/send-page";
import { StateBadge } from "@/components/state-badge";
import { churchBranches, getBranches } from "@/lib/branches";
import { cardLink } from "@/lib/cards";
import { kindOf, KINDS } from "@/lib/certificates";
import { demoInstance } from "@/lib/demo";
import { longDay, shortDay } from "@/lib/door";
import {
  age,
  dayMonth,
  EXCUSE,
  type Excuse,
  FAMILY_ROLE,
  familyWord,
  type MemberRow,
  memberState,
  monthYear,
  STATUS,
} from "@/lib/members";
import { givingAccess } from "@/lib/giving-access";
import type { History } from "@/lib/moves";
import { getSettings } from "@/lib/org";
import { HEAD, OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { addToDepartment, leaveDepartment } from "../../departments/actions";
import {
  endExcuse,
  eraseMember,
  joinFamily,
  leaveFamily,
  newCard,
  removeChild,
  saveChild,
  saveExcuse,
  setMemberStatus,
} from "../actions";

export const metadata: Metadata = { title: "Member" };

export default async function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, member: me } = await requireRoles(OFFICE);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [
    settings,
    branches,
    row,
    listed,
    excuses,
    places,
    departments,
    address,
    access,
    papers,
    phones,
    everywhere,
    moving,
  ] = await Promise.all([
    getSettings(),
    getBranches(),
    supabase
      .from("members")
      .select("id, branch_id, branch_since, code, address, family_id, family_role, no_messages")
      .eq("id", id)
      .is("erased_at", null)
      .maybeSingle()
      .then(rows),
    supabase.from("member_list").select("*").eq("id", id).maybeSingle().then(rows),
    supabase
      .from("excuses")
      .select("id, reason, note, from_date, until_date")
      .eq("member_id", id)
      .order("from_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(5)
      .then(rows),
    supabase
      .from("department_members")
      .select("department_id, part")
      .eq("member_id", id)
      .then(rows),
    supabase
      .from("departments")
      .select("id, name, branch_id")
      .eq("active", true)
      .order("name")
      .then(rows),
    appAddress(),
    givingAccess(),
    supabase
      .rpc("certificate_list", { p_member: id })
      .neq("status", "cancelled")
      .order("held_on", { ascending: false })
      .order("id")
      .then(rows),
    supabase
      .rpc("member_phone_list", { p_member: id })
      .then(rows)
      .then((r) => r as PhoneRow[]),
    churchBranches(),
    supabase.rpc("move_list").eq("member_id", id).eq("status", "waiting").maybeSingle().then(rows),
  ]);
  if (!row || !listed) notFound();
  const member = listed as MemberRow;
  const [relatives, children] = row.family_id
    ? await Promise.all([
        supabase
          .from("members")
          .select("id, branch_id, first_name, last_name, number, gender, family_role")
          .eq("family_id", row.family_id)
          .neq("id", id)
          .order("birth_date", { nullsFirst: false })
          .order("id")
          .then(rows),
        supabase
          .from("children")
          .select("id, name, gender, birth_date")
          .eq("family_id", row.family_id)
          .order("birth_date", { nullsFirst: false })
          .order("id")
          .then(rows),
      ])
    : [[], []];
  // The last main services that were recorded, and whether this member came.
  const services = rows(
    await supabase
      .from("service_totals")
      .select("id, name, service_date")
      .eq("branch_id", row.branch_id)
      .eq("is_main", true)
      .gt("members", 0)
      .order("service_date", { ascending: false })
      .order("starts_at", { ascending: false })
      .order("id")
      .limit(8),
  );
  const came = new Set(
    services.length === 0
      ? []
      : rows(
          await supabase
            .from("attendance")
            .select("service_id")
            .eq("member_id", id)
            .in(
              "service_id",
              services.map((s) => s.id ?? ""),
            ),
        ).map((a) => a.service_id),
  );
  // Only somebody who moved brings a history from other branches.
  const history = row.branch_since
    ? (rows(await supabase.rpc("member_history", { p_member: id })) as unknown as History)
    : null;
  const today = todayIso(settings.timezone);
  const link = cardLink(address, row.code);
  const own = { member: id };
  const mine = places.flatMap((p) => {
    const department = departments.find((d) => d.id === p.department_id);
    return department ? [{ ...department, part: p.part }] : [];
  });
  const others = departments.filter(
    (d) => d.branch_id === row.branch_id && !mine.some((m) => m.id === d.id),
  );
  const branch = branches.several ? branches.all.find((b) => b.id === row.branch_id) : null;
  return (
    <>
      <header className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-4">
        <Initials name={member.name} size="lg" />
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="font-display text-2xl font-extrabold break-words md:text-3xl">
            {member.name}
          </h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-ink-soft">
            <StateBadge state={memberState(member, today)} />
            <span>{member.number}</span>
            {member.joined_on ? (
              <span>Member since {monthYear(member.joined_on, "long")}</span>
            ) : null}
            {branch ? <span>{branch.name}</span> : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {member.excuse ? (
            <ConfirmAction
              action={endExcuse}
              fields={own}
              triggerLabel={
                <>
                  <CalendarOff aria-hidden="true" />
                  Is back
                </>
              }
              triggerSize="md"
              title={`Is ${member.first_name} back?`}
              description="The excuse ends today. From now on, missed services count again."
              confirmLabel="Yes, is back"
              variant="primary"
            />
          ) : member.status === "active" ? (
            <FormDialog
              trigger={
                <>
                  <CalendarOff aria-hidden="true" />
                  Record an excuse
                </>
              }
              title={`Why is ${member.first_name} away?`}
              description="While the excuse is open, nobody is asked to call them for missing services."
              action={saveExcuse}
            >
              <input type="hidden" name="member" value={id} />
              <FormField name="reason" label="Reason" required>
                <Select defaultValue="">
                  <option value="">Choose</option>
                  {Object.entries(EXCUSE).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField name="from" label="First day away" required>
                  <Input type="date" defaultValue={today} />
                </FormField>
                <FormField name="until" label="Last day" hint="Leave empty when not known.">
                  <Input type="date" />
                </FormField>
              </div>
              <FormField name="note" label="Note">
                <Input maxLength={200} />
              </FormField>
            </FormDialog>
          ) : null}
          <a
            href={`/members/cards?member=${id}`}
            className={buttonVariants({ variant: "secondary" })}
          >
            <QrIcon aria-hidden="true" />
            Print card
          </a>
          {access.givers ? (
            <Link
              href={`/giving/members/${id}`}
              className={buttonVariants({ variant: "secondary" })}
            >
              <HandCoins aria-hidden="true" />
              Giving
            </Link>
          ) : null}
          <Link href={`/members/${id}/edit`} className={buttonVariants({ variant: "primary" })}>
            <Pencil aria-hidden="true" />
            Edit
          </Link>
        </div>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel
            title="Family"
            actions={
              <>
                <FormDialog
                  trigger="Add a member"
                  size="sm"
                  title={`Family of ${member.first_name}`}
                  description="Both must be members already."
                  action={joinFamily}
                >
                  <input type="hidden" name="member" value={id} />
                  <MemberPicker name="other" label="Family member" />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField name="other_role" label="They are the" required>
                      <FamilySelect />
                    </FormField>
                    <FormField name="role" label={`${member.first_name} is the`} required>
                      <FamilySelect value={row.family_role} />
                    </FormField>
                  </div>
                </FormDialog>
                <FormDialog
                  trigger="Add a child"
                  size="sm"
                  title="Add a child"
                  description="For children who are not members yet."
                  action={saveChild}
                >
                  <ChildFields member={id} id={randomUUID()} today={today} />
                </FormDialog>
              </>
            }
          >
            {relatives.length + children.length === 0 ? (
              <p className="text-[15px] text-muted">Nobody recorded yet.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border-subtle">
                {relatives.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-2">
                    <Initials name={`${r.first_name} ${r.last_name}`} />
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/members/${r.id}`}
                        className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
                      >
                        {r.first_name} {r.last_name}
                      </Link>
                      <p className="-mt-2 text-sm text-ink-soft">
                        {familyWord(r.family_role, r.gender)}, {r.number}
                      </p>
                    </div>
                  </li>
                ))}
                {children.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 py-2">
                    <Initials name={c.name} />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{c.name}</p>
                      <p className="text-sm text-ink-soft">
                        {familyWord("child", c.gender)}
                        {c.birth_date ? `, ${years(age(c.birth_date, today))}` : ""}
                      </p>
                    </div>
                    <FormDialog
                      trigger={
                        <>
                          Edit<span className="sr-only"> {c.name}</span>
                        </>
                      }
                      size="sm"
                      title={`Edit ${c.name}`}
                      description="A child who becomes a member is added as a member, then removed here."
                      action={saveChild}
                    >
                      <ChildFields member={id} id={c.id} child={c} today={today} />
                    </FormDialog>
                    <ConfirmAction
                      action={removeChild}
                      fields={{ ...own, child: c.id }}
                      triggerLabel={
                        <>
                          Remove<span className="sr-only"> {c.name}</span>
                        </>
                      }
                      title={`Remove ${c.name}?`}
                      description="The child is taken off the family's record."
                      confirmLabel="Remove"
                    />
                  </li>
                ))}
              </ul>
            )}
            {row.family_id && relatives.length > 0 ? (
              <div className="mt-2">
                <ConfirmAction
                  action={leaveFamily}
                  fields={own}
                  triggerLabel={`Take ${member.first_name} out of this family`}
                  triggerVariant="ghost"
                  title={`Take ${member.first_name} out of this family?`}
                  description="The others stay together. Children stay with them."
                  confirmLabel="Take out"
                />
              </div>
            ) : null}
          </Panel>
          <Panel title="Attendance">
            <p className="text-[15px] text-ink-soft">
              {member.last_seen
                ? `Last seen ${longDay(member.last_seen)}.`
                : "Not checked in at a service yet."}
              {member.missed ? ` Missed ${weeks(member.missed)} in a row since.` : ""}
            </p>
            {services.length > 0 ? (
              <ul aria-label="Last services" className="mt-3 flex flex-wrap gap-2">
                {services.toReversed().map((s) => (
                  <li
                    key={s.id}
                    className={cn(
                      "flex min-w-16 flex-col items-center gap-1 rounded-lg px-2 py-2 text-sm",
                      came.has(s.id ?? "") ? "bg-tint text-primary-dark" : "bg-surface-muted",
                    )}
                  >
                    {came.has(s.id ?? "") ? (
                      <Check aria-label="Came" className="size-4" />
                    ) : (
                      <Minus aria-label="Not there" className="size-4 text-muted" />
                    )}
                    <span className="whitespace-nowrap">{shortDay(s.service_date ?? "")}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </Panel>
          <Panel title="Excuses">
            {excuses.length === 0 ? (
              <p className="text-[15px] text-muted">None recorded.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border-subtle">
                {excuses.map((e) => (
                  <li key={e.id} className="py-3">
                    <p className="font-semibold">{EXCUSE[e.reason as Excuse]}</p>
                    <p className="text-sm text-ink-soft">
                      {date(e.from_date)}{" "}
                      {e.until_date ? `to ${date(e.until_date)}` : "until they are back"}
                      {e.note ? `. ${e.note}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel
            title="Certificates"
            actions={
              <Link
                href={`/certificates/new?member=${id}`}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                New certificate
              </Link>
            }
          >
            {papers.length === 0 ? (
              <p className="text-[15px] text-muted">None made yet.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border-subtle">
                {papers.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <Link
                      href={`/certificates/${c.id}`}
                      className="inline-flex min-h-11 flex-col justify-center text-primary underline-offset-4 hover:underline"
                    >
                      <span className="font-semibold">{KINDS[kindOf(c.kind)].label}</span>
                      <span className="text-sm text-ink-soft">
                        {c.number}, {date(c.held_on)}
                      </span>
                    </Link>
                    {c.status === "waiting" ? <Badge variant="warning">To sign</Badge> : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {history ? <Before history={history} /> : null}
          <Panel title="Changes">
            <p className="text-[15px] text-ink-soft">
              Somebody who left stays on record and can come back.
            </p>
            {moving ? (
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px]">
                <span>Wants to move, asked {date(moving.asked_on)}.</span>
                <WaitingFor branch={moving.to_name} />
                {moving.can_cancel ? <TakeBack move={moving} /> : null}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              {member.status === "active" && !moving && everywhere.length > 1 ? (
                <MoveDialog
                  member={{
                    id,
                    firstName: member.first_name,
                    hasFamily: relatives.some((r) => r.branch_id === row.branch_id),
                  }}
                  to={everywhere.filter((b) => b.id !== row.branch_id)}
                  trigger="Move to another branch"
                  size="sm"
                />
              ) : null}
              <FormDialog
                trigger="Change the status"
                size="sm"
                title={`Status of ${member.name}`}
                description="People who left or passed away are no longer counted, checked in or messaged."
                action={setMemberStatus}
              >
                <input type="hidden" name="member" value={id} />
                <FormField name="status" label="Status" required>
                  <Select defaultValue={member.status}>
                    {Object.entries(STATUS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </FormDialog>
              {memberHas(me, HEAD) ? (
                <ConfirmAction
                  action={eraseMember}
                  fields={own}
                  triggerLabel="Remove their details"
                  title={`Remove everything about ${member.name}?`}
                  description="For somebody who asks for it. Name, phone, address, birthday, excuses and departments are gone for good. Numbers in reports stay, without a name."
                  confirmLabel="Remove for good"
                />
              ) : null}
            </div>
          </Panel>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Card className="flex-row flex-wrap items-center gap-5 p-5">
            <QrCode text={link} label={`QR code of ${member.name}`} className="size-28" />
            <div className="min-w-0 flex-1 basis-40">
              <p className="font-display text-xl font-bold">{member.number}</p>
              <p className="mb-2 text-sm text-ink-soft">Ushers scan this at the door.</p>
              <ConfirmAction
                action={newCard}
                fields={own}
                triggerLabel="Card lost?"
                title="Make a new QR code?"
                description="The old card stops working at once. Print the new one afterwards."
                confirmLabel="Make a new code"
                variant="primary"
              />
            </div>
          </Card>
          {member.status === "active" ? (
            <MemberPagePanel phones={phones}>
              <SendPage id={id} name={member.name} demo={Boolean(demoInstance())} />
            </MemberPagePanel>
          ) : null}
          <Panel title="Contact">
            <dl className="flex flex-col divide-y divide-border-subtle text-[15px]">
              <Line label="Phone">
                {member.phone ? (
                  <a
                    href={`tel:${member.phone}`}
                    className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
                  >
                    {formatPhone(member.phone)}
                  </a>
                ) : (
                  "None"
                )}
              </Line>
              <Line label="Address">{row.address ?? "None"}</Line>
              <Line label="Birthday">
                {member.birth_date ? dayMonth(member.birth_date) : "Not known"}
              </Line>
              <Line label="Messages">{row.no_messages ? "Does not want any" : "Yes"}</Line>
            </dl>
          </Panel>
          <Panel
            title="Departments"
            actions={
              others.length > 0 && member.status === "active" ? (
                <FormDialog
                  trigger="Add"
                  size="sm"
                  title={`Add ${member.first_name} to a department`}
                  description="A member can be in several departments."
                  action={addToDepartment}
                >
                  <input type="hidden" name="member" value={id} />
                  <FormField name="department" label="Department" required>
                    <Select defaultValue="">
                      <option value="">Choose</option>
                      {others.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                  <FormField name="part" label="What they do there" hint="For example Alto.">
                    <Input maxLength={40} />
                  </FormField>
                </FormDialog>
              ) : undefined
            }
          >
            {mine.length === 0 ? (
              <p className="text-[15px] text-muted">None yet.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border-subtle">
                {mine.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 py-1.5">
                    <Link
                      href={`/departments/${d.id}`}
                      className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      {d.name}
                      {d.part ? (
                        <span className="ml-2 text-sm font-normal text-ink-soft">{d.part}</span>
                      ) : null}
                    </Link>
                    <ConfirmAction
                      action={leaveDepartment}
                      fields={{ ...own, department: d.id }}
                      triggerLabel={
                        <>
                          Remove<span className="sr-only"> from {d.name}</span>
                        </>
                      }
                      title={`Take ${member.first_name} out of ${d.name}?`}
                      description="They stay a member of the church."
                      confirmLabel="Take out"
                    />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <PrivateNote>
            Giving is not shown here. Only the treasurer and {member.first_name} can see it.
          </PrivateNote>
        </div>
      </div>
    </>
  );
}

/** What they bring along from the branches they were in before (CHU-20). */
function Before({ history }: { history: History }) {
  return (
    <Panel title="In other branches">
      <ul className="-my-1 flex flex-col divide-y divide-border-subtle text-[15px]">
        {history.moves.map((m) => (
          <li key={m.id} className="py-3">
            <p className="font-semibold">
              Moved from {m.from} to {m.to}
            </p>
            <p className="text-sm text-ink-soft">{date(m.on)}</p>
          </li>
        ))}
        {history.services.map((s) => (
          <li key={s.branch} className="py-3">
            <p className="font-semibold">
              {s.times} {s.times === 1 ? "service" : "services"} in {s.branch}
            </p>
            <p className="text-sm text-ink-soft">The last on {date(s.last)}</p>
          </li>
        ))}
        {history.certificates.map((c) => (
          <li key={c.id} className="py-3">
            <p className="font-semibold">
              {KINDS[kindOf(c.kind)].label}, {c.branch}
            </p>
            <p className="text-sm text-ink-soft">
              {c.number}, {date(c.held_on)}
            </p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const weeks = (n: number) => (n === 1 ? "one week" : `${n} weeks`);
const years = (n: number) => (n === 1 ? "1 year" : `${n} years`);

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4">
      <dt className="text-ink-soft">{label}</dt>
      <dd className="min-w-0 text-right font-semibold break-words">{children}</dd>
    </div>
  );
}

function FamilySelect({ value }: { value?: string | null }) {
  return (
    <Select defaultValue={value ?? ""}>
      <option value="">Choose</option>
      {Object.entries(FAMILY_ROLE).map(([key, label]) => (
        <option key={key} value={key}>
          {label}
        </option>
      ))}
    </Select>
  );
}

function ChildFields({
  member,
  id,
  child,
  today,
}: {
  member: string;
  id: string;
  child?: { name: string; gender: string | null; birth_date: string | null };
  today: string;
}) {
  return (
    <>
      <input type="hidden" name="member" value={member} />
      <input type="hidden" name="id" value={id} />
      <FormField name="name" label="Name" required>
        <Input defaultValue={child?.name} maxLength={120} autoComplete="off" />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="gender" label="Boy or girl">
          <Select defaultValue={child?.gender ?? ""}>
            <option value="">Not recorded</option>
            <option value="female">Girl</option>
            <option value="male">Boy</option>
          </Select>
        </FormField>
        <FormField name="birth_date" label="Birthday">
          <Input type="date" max={today} defaultValue={child?.birth_date ?? ""} />
        </FormField>
      </div>
    </>
  );
}
