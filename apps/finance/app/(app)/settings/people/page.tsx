import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { ActionForm, ConfirmAction, FormField, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { DialogForm } from "@/components/settings/dialog-form";
import { RoleField } from "@/components/settings/role-field";
import { DemoNote } from "@/components/settings/demo-note";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { pageFrom, pageOf } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { OWNER, ROLE_LABEL, type Role, ROLES } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";
import { createUser, saveReader, setMembershipStatus } from "../actions";

const W = words.setup;
const P = W.people;
export const metadata: Metadata = { title: P.title };

type Props = { searchParams: Promise<{ page?: string }> };

const after = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

/** Who may sign in. */
export default async function PeoplePage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles(OWNER);
  // An Admin adds and stops everybody but an Owner; the database checks it too.
  const isOwner = member.roles.includes("owner");
  const roles = isOwner ? ROLES : ROLES.filter((r) => r !== "owner");
  const page = pageFrom((await searchParams).page);
  const [show, settings, people, readers] = await Promise.all([
    getShow(),
    getSettings(),
    supabase
      .from("memberships")
      .select("user_id, role, status, display_name")
      .order("display_name")
      .order("user_id")
      .order("role")
      .limit(1000)
      .then(rows),
    supabase.from("readers").select("user_id, until, sees_pay").limit(1000).then(rows),
  ]);
  const today = todayIso(settings.timezone);
  return (
    <>
      <PageHeader
        title={P.title}
        description={P.about}
        back={{ href: "/settings", label: W.back }}
      />
      <DemoNote />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <TableScroll
          label={P.title}
          foot={
            <Pages
              label={P.title}
              page={page}
              total={people.length}
              hrefFor={pageHref("/settings/people", {})}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{P.name}</Th>
                <Th className="@max-xl:hidden">{P.role}</Th>
                <Th>{P.state}</Th>
                <Th>
                  <span className="sr-only">{words.menu.more}</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {pageOf(people, page).map((m) => {
                const active = m.status === "active";
                const role = ROLE_LABEL[m.role as Role] ?? m.role;
                const name = m.display_name ?? "";
                const reader =
                  m.role === "auditor" ? readers.find((r) => r.user_id === m.user_id) : undefined;
                const over = active && reader !== undefined && reader.until < today;
                return (
                  <tr key={`${m.user_id}-${m.role}`}>
                    <Td className="font-semibold">
                      {name}
                      <span className="block text-sm font-normal text-muted @xl:hidden">
                        {role}
                      </span>
                    </Td>
                    <Td className="@max-xl:hidden">{role}</Td>
                    <Td>
                      <State look={active && !over ? "done" : "wrong"}>
                        {over ? P.isOver : active ? P.active : P.stopped}
                      </State>
                      {reader ? (
                        <span className="mt-1 block text-sm text-muted">
                          {[P.untilDay(show.day(reader.until)), reader.sees_pay ? P.seesPay : ""]
                            .filter(Boolean)
                            .join(", ")}
                        </span>
                      ) : null}
                    </Td>
                    <Td className="text-right">
                      {m.user_id === member.userId ? (
                        <span className="text-muted">{P.you}</span>
                      ) : m.role === "owner" && !isOwner ? null : (
                        <div className="flex flex-wrap justify-end gap-2">
                          {reader ? (
                            <DialogForm
                              action={saveReader}
                              button={P.reader}
                              small
                              title={P.readerOf(name)}
                            >
                              <input type="hidden" name="user_id" value={m.user_id} />
                              <FormField name="until" label={P.until} hint={P.untilHint} required>
                                <Input
                                  type="date"
                                  min={today}
                                  defaultValue={over ? after(today, 30) : reader.until}
                                />
                              </FormField>
                              {isOwner ? (
                                <FormField name="pay" label={P.sees} hint={P.seesAbout} required>
                                  <Select defaultValue={reader.sees_pay ? "yes" : "no"}>
                                    <option value="no">{words.payroll.no}</option>
                                    <option value="yes">{words.payroll.yes}</option>
                                  </Select>
                                </FormField>
                              ) : null}
                            </DialogForm>
                          ) : null}
                          <ConfirmAction
                            action={setMembershipStatus}
                            fields={{
                              user_id: m.user_id,
                              role: m.role,
                              status: active ? "suspended" : "active",
                            }}
                            triggerLabel={
                              <>
                                {active ? P.stop : P.restore}
                                <span className="sr-only">: {name}</span>
                              </>
                            }
                            title={active ? P.stopAsk(name) : P.restoreAsk(name)}
                            description={active ? P.stopAbout : P.restoreAbout}
                            confirmLabel={active ? P.stop : P.restore}
                            variant={active ? "danger" : "primary"}
                          />
                        </div>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </TableScroll>
        <Card className="p-4 sm:p-6" aria-labelledby="add">
          <h2 id="add" className="mb-4 font-display text-[19px] font-bold">
            {P.add}
          </h2>
          <ActionForm action={createUser} resetOnSuccess={false} aria-label={P.add}>
            <FormField name="display_name" label={P.name} required>
              <Input maxLength={120} />
            </FormField>
            <FormField name="email" label={P.email} required>
              <Input type="email" />
            </FormField>
            <RoleField roles={roles} today={today} usual={after(today, 30)} />
            <dl className="space-y-1.5 text-sm text-muted">
              {roles.map((r) => (
                <div key={r}>
                  <dt className="inline font-semibold text-ink-soft">{ROLE_LABEL[r]}: </dt>
                  <dd className="inline">{P.roles[r]}</dd>
                </div>
              ))}
            </dl>
            <div>
              <SubmitButton>{P.create}</SubmitButton>
            </div>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
