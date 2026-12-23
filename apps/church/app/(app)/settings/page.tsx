import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Section } from "@corex/product/components/section";
import { date } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { TabLinks } from "@corex/ui/components/tab-links";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import type { Metadata } from "next";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { BranchChoice } from "@/components/branch-choice";
import { Tick } from "@/components/tick";
import { FormDialog } from "@/components/form-dialog";
import { getBranches } from "@/lib/branches";
import { demoInstance } from "@/lib/demo";
import { readOptions } from "@/lib/options";
import { givingTypes } from "@/lib/giving-data";
import { getSettings } from "@/lib/org";
import { HEAD, ROLE_DETAIL, ROLE_LABEL, ROLES, roleLabel } from "@/lib/roles";
import { requireRoles, type Session } from "@/lib/session";
import {
  addRole,
  addStaff,
  saveBranch,
  saveChurch,
  saveGivingType,
  setBranchActive,
  setGivingNames,
  setStaffBranches,
  setStaffStatus,
} from "./actions";

export const metadata: Metadata = { title: "Settings" };

const TABS = { church: "Church", users: "Users", giving: "Giving", branches: "Branches" } as const;
type Tab = keyof typeof TABS;
const BOX = "rounded-xl border border-border bg-background p-5";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await requireRoles(HEAD);
  const { tab } = await searchParams;
  const open: Tab = tab === "users" || tab === "giving" || tab === "branches" ? tab : "church";
  return (
    <>
      <PageHeader title="Settings" description="Your church, who uses it, and its branches." />
      {demoInstance() ? (
        <Alert tone="info" className="mb-6">
          You can look at every setting here. Saving them is turned off in the demo.
        </Alert>
      ) : null}
      <TabLinks
        label="Settings"
        className="mb-6"
        tabs={Object.entries(TABS).map(([key, label]) => ({
          href: key === "church" ? "/settings" : `/settings?tab=${key}`,
          label,
          active: key === open,
        }))}
      />
      {open === "church" ? (
        <Church />
      ) : open === "users" ? (
        <Users session={session} />
      ) : open === "giving" ? (
        <Giving session={session} />
      ) : (
        <Branches session={session} />
      )}
    </>
  );
}

async function Church() {
  const settings = await getSettings();
  const options = readOptions(settings.config);
  return (
    <ActionForm
      action={saveChurch}
      resetOnSuccess={false}
      aria-label="Church"
      className={`max-w-4xl ${BOX}`}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="org_name" label="Name" required>
          <Input defaultValue={settings.orgName} maxLength={80} />
        </FormField>
        <FormField name="phone" label="Phone">
          <Input type="tel" defaultValue={settings.phone ?? ""} />
        </FormField>
        <FormField name="address" label="Address">
          <Input defaultValue={settings.address ?? ""} />
        </FormField>
        <FormField name="email" label="Email">
          <Input type="email" defaultValue={settings.email ?? ""} />
        </FormField>
        <FormField
          name="member_prefix"
          label="Letters before the member number"
          hint="For example CCC, for CCC-0214. Numbers already given stay as they are."
        >
          <Input
            defaultValue={options.member_prefix ?? ""}
            maxLength={5}
            autoComplete="off"
            className="uppercase"
          />
        </FormField>
      </div>
      <p className="text-[15px] text-muted">
        The name, address and phone are on every receipt, statement and certificate.
      </p>
      <SubmitButton variant="accent" size="lg" className="self-start">
        Save
      </SubmitButton>
    </ActionForm>
  );
}

async function Users({ session: { supabase, member } }: { session: Session }) {
  const [memberships, given, { all, several }] = await Promise.all([
    supabase
      .from("memberships")
      .select("user_id, role, status, display_name")
      .order("display_name")
      .order("role")
      .then(rows),
    supabase.from("staff_branches").select("user_id, branch_id").then(rows),
    getBranches(),
  ]);
  const people = [...new Map(memberships.map((m) => [m.user_id, m.display_name]))];
  /** Null: every branch. */
  const branchesOf = (user: string): string[] | null => {
    const mine = given.filter((g) => g.user_id === user);
    if (mine.some((g) => g.branch_id === null)) return null;
    return mine.flatMap((g) => g.branch_id ?? []);
  };
  const where = (user: string, role: string) => {
    const ids = role === "admin" ? null : branchesOf(user);
    if (ids === null) return "Every branch";
    const names = all.filter((b) => ids.includes(b.id)).map((b) => b.name);
    return names.join(", ") || "None yet: sees nothing";
  };
  return (
    <div className="flex max-w-5xl flex-col gap-8">
      <TableScroll label="Users">
        <Table>
          <thead>
            <tr>
              <Th>Name</Th>
              <Th>Role</Th>
              {several ? <Th>Works in</Th> : null}
              <Th>Access</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {memberships.map((m) => {
              const active = m.status === "active";
              const own = m.user_id === member.userId;
              return (
                <tr key={`${m.user_id}-${m.role}`}>
                  <Td className="font-semibold">{m.display_name}</Td>
                  <Td>{roleLabel([m.role])}</Td>
                  {several ? <Td>{where(m.user_id, m.role)}</Td> : null}
                  <Td>
                    <Badge variant={active ? "brand" : "danger"}>
                      {active ? "Active" : "Suspended"}
                    </Badge>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap justify-end gap-2">
                      {several && m.role !== "admin" ? (
                        <FormDialog
                          trigger={
                            <>
                              Branches<span className="sr-only"> of {m.display_name}</span>
                            </>
                          }
                          size="sm"
                          title={`Where ${m.display_name} works`}
                          description="They see the members, attendance and money of these branches only."
                          action={setStaffBranches}
                        >
                          <input type="hidden" name="user_id" value={m.user_id} />
                          <BranchChoice
                            branches={all}
                            given={branchesOf(m.user_id)}
                            prefix={`${m.user_id}-${m.role}`}
                          />
                        </FormDialog>
                      ) : null}
                      {own ? null : (
                        <ConfirmAction
                          action={setStaffStatus}
                          fields={{
                            user_id: m.user_id,
                            role: m.role,
                            status: active ? "suspended" : "active",
                          }}
                          triggerLabel={
                            <>
                              {active ? "Suspend" : "Restore"}
                              <span className="sr-only">
                                {" "}
                                {m.display_name}, {roleLabel([m.role])}
                              </span>
                            </>
                          }
                          title={`${active ? "Suspend" : "Restore"} ${m.display_name}?`}
                          description={
                            active
                              ? "They lose this role at once, even if signed in. What they recorded stays."
                              : "They can sign in again with their existing password."
                          }
                          confirmLabel={active ? "Suspend" : "Restore"}
                          variant={active ? "danger" : "primary"}
                        />
                      )}
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </TableScroll>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Section title="Add a user" id="add-user">
          <ActionForm
            action={addStaff}
            resetOnSuccess={false}
            aria-label="Add a user"
            className={BOX}
          >
            <FormField name="display_name" label="Name" required>
              <Input maxLength={80} autoComplete="off" />
            </FormField>
            <FormField name="email" label="Email" required>
              <Input type="email" autoComplete="off" />
            </FormField>
            <FormField name="role" label="Role" required>
              <RoleSelect />
            </FormField>
            <BranchChoice branches={all} prefix="new-user" />
            <SubmitButton className="self-start">Create the account</SubmitButton>
          </ActionForm>
        </Section>
        <Section
          title="Give a second role"
          id="add-role"
          description="For somebody who does two jobs. They keep one sign-in."
        >
          <ActionForm action={addRole} aria-label="Give a second role" className={BOX}>
            <FormField name="user_id" label="Person" required>
              <Select defaultValue="">
                <option value="">Choose</option>
                {people
                  .filter(([id]) => id !== member.userId)
                  .map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
              </Select>
            </FormField>
            <FormField name="role" label="Second role" required>
              <RoleSelect />
            </FormField>
            <SubmitButton className="self-start">Give the role</SubmitButton>
          </ActionForm>
        </Section>
      </div>
      <Section title="What each role can do" id="roles">
        <dl className={`flex flex-col divide-y divide-border-subtle ${BOX} py-2`}>
          {ROLES.map((r) => (
            <div key={r} className="flex flex-col gap-0.5 py-3 sm:flex-row sm:gap-4">
              <dt className="w-44 shrink-0 font-semibold">{ROLE_LABEL[r]}</dt>
              <dd className="text-ink-soft">{ROLE_DETAIL[r]}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </div>
  );
}

function RoleSelect() {
  return (
    <Select defaultValue="">
      <option value="">Choose</option>
      {ROLES.map((r) => (
        <option key={r} value={r}>
          {ROLE_LABEL[r]}
        </option>
      ))}
    </Select>
  );
}

async function Giving({ session: { supabase } }: { session: Session }) {
  const [settings, types, names] = await Promise.all([
    getSettings(),
    givingTypes(supabase),
    supabase.rpc("giving_names_state").then((r) => rows(r).at(0)),
  ]);
  const opened = names?.opened ?? false;
  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <section className={BOX} aria-labelledby="names">
        <h2 id="names" className="text-lg font-bold">
          Who sees names
        </h2>
        <p className="mt-1 mb-4 text-[15px] text-ink-soft">
          {opened
            ? "The treasurer and the pastors see who gave what."
            : "Only the treasurer sees who gave what. Pastors see the totals."}
          {names
            ? ` Changed by ${names.changed_by}, ${date(names.changed_at, settings.timezone)}.`
            : ""}
        </p>
        <ConfirmAction
          action={setGivingNames}
          fields={{ open: opened ? "" : "true" }}
          triggerLabel={opened ? "Keep names with the treasurer" : "Let pastors see names"}
          title={opened ? "Close the names again?" : "Let pastors see who gave what?"}
          description={
            opened
              ? "Pastors then see totals only."
              : "The treasurer sees that this was opened, by whom and when."
          }
          confirmLabel={opened ? "Close them" : "Open them"}
          variant="primary"
        />
      </section>
      <section className={BOX} aria-labelledby="types">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 id="types" className="text-lg font-bold">
            Types of giving
          </h2>
          <FormDialog
            trigger="Add a type"
            size="sm"
            title="Add a type"
            description="It appears in every count, and on envelopes and payments."
            action={saveGivingType}
          >
            <input type="hidden" name="active" value="true" />
            <FormField name="name" label="Name" required>
              <Input maxLength={40} autoComplete="off" />
            </FormField>
          </FormDialog>
        </div>
        <ul className="flex flex-col divide-y divide-border-subtle">
          {types.map((t) => (
            <li key={t.id} className="flex min-h-14 items-center justify-between gap-3 py-2">
              <p className="min-w-0 font-semibold break-words">
                {t.name}
                {t.active ? null : <Badge className="ml-2">Not used now</Badge>}
              </p>
              <FormDialog
                trigger={
                  <>
                    Edit<span className="sr-only"> {t.name}</span>
                  </>
                }
                size="sm"
                title={`Edit ${t.name}`}
                description="A new name also shows on money already written down."
                action={saveGivingType}
              >
                <input type="hidden" name="id" value={t.id} />
                <FormField name="name" label="Name" required>
                  <Input defaultValue={t.name} maxLength={40} autoComplete="off" />
                </FormField>
                <Tick name="active" label="Use it for new money" defaultChecked={t.active} />
              </FormDialog>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

async function Branches({ session: { supabase } }: { session: Session }) {
  const [all, plan] = await Promise.all([
    supabase
      .from("branches")
      .select("id, name, address, is_main, active")
      .order("is_main", { ascending: false })
      .order("name")
      .then(rows),
    supabase.from("plan").select("max_branches").maybeSingle().then(rows),
  ]);
  const branches = all.filter((b) => b.active);
  const closed = all.filter((b) => !b.active);
  const room = branches.length < (plan?.max_branches ?? 1);
  const fields = (b?: { name: string; address: string | null }) => (
    <>
      <FormField name="name" label="Name" required>
        <Input defaultValue={b?.name} maxLength={80} />
      </FormField>
      <FormField name="address" label="Address">
        <Input defaultValue={b?.address ?? ""} maxLength={160} />
      </FormField>
    </>
  );
  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <ul className="flex flex-col divide-y divide-border-subtle rounded-xl border border-border bg-background px-5">
        {branches.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="min-w-0">
              <p className="font-semibold">
                {b.name}
                {b.is_main ? <Badge className="ml-2">Main</Badge> : null}
              </p>
              <p className="text-[15px] text-muted">{b.address ?? "No address yet"}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {b.is_main ? null : (
                <ConfirmAction
                  action={setBranchActive}
                  fields={{ id: b.id, active: "no" }}
                  triggerLabel={
                    <>
                      Close<span className="sr-only"> {b.name}</span>
                    </>
                  }
                  title={`Close ${b.name}?`}
                  description="First move its members to another branch and finish its money. Its records stay in the reports of all branches, and it no longer counts in your plan."
                  confirmLabel="Close the branch"
                />
              )}
              <FormDialog
                trigger={
                  <>
                    Edit<span className="sr-only"> {b.name}</span>
                  </>
                }
                size="sm"
                title={`Edit ${b.name}`}
                description="The name is shown wherever branches are."
                action={saveBranch}
              >
                <input type="hidden" name="id" value={b.id} />
                {fields(b)}
              </FormDialog>
            </div>
          </li>
        ))}
      </ul>
      {closed.length > 0 ? (
        <section aria-labelledby="closed-branches">
          <h2 id="closed-branches" className="mb-2 text-lg font-bold">
            Closed branches
          </h2>
          <ul className="flex flex-col divide-y divide-border-subtle rounded-xl border border-border bg-background px-5">
            {closed.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <p className="min-w-0 font-semibold break-words">{b.name}</p>
                {room ? (
                  <ConfirmAction
                    action={setBranchActive}
                    fields={{ id: b.id, active: "yes" }}
                    triggerLabel={
                      <>
                        Open again<span className="sr-only">: {b.name}</span>
                      </>
                    }
                    title={`Open ${b.name} again?`}
                    description="It counts in your plan again, and members can move there."
                    confirmLabel="Open the branch"
                    variant="primary"
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {room ? (
        <div>
          <FormDialog
            trigger="Add a branch"
            variant="primary"
            title="Add a branch"
            description="A branch has its own members, attendance, departments and money."
            action={saveBranch}
            submit="Open the branch"
          >
            {fields()}
          </FormDialog>
        </div>
      ) : (
        <p className="text-[15px] text-ink-soft">
          Does your church have more branches? Ask Corex to add one. Each branch has its own
          members, attendance and money, and the head pastor sees them all.
        </p>
      )}
    </div>
  );
}
