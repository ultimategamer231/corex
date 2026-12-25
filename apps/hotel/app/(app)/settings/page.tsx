import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Section } from "@corex/product/components/section";
import { website } from "@corex/product/demo";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { TabLinks } from "@corex/ui/components/tab-links";
import {
  BedDouble,
  Building2,
  Check,
  KeyRound,
  Lock,
  MessageCircle,
  MessageSquareText,
  PartyPopper,
  ShieldCheck,
  Smartphone,
  UtensilsCrossed,
  Wallet,
  Wrench,
} from "lucide-react";
import type { Metadata } from "next";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Lines, Note, Tile } from "@/components/bits";
import { FeatureSwitch } from "@/components/feature-switch";
import { Cell, Head, HotelTable } from "@/components/table";
import { Tick } from "@/components/tick";
import { clockTime } from "@/lib/board";
import { shortDay } from "@/lib/days";
import { demoInstance } from "@/lib/demo";
import { getFeatures } from "@/lib/feature-state";
import {
  ALWAYS_INCLUDED,
  FEATURE_GROUPS,
  FEATURE_IDS,
  type FeatureId,
  FEATURES,
} from "@/lib/features";
import { getSettings } from "@/lib/org";
import { OWNER, ROLE_DETAIL, ROLE_LABEL, ROLES, roleLabel } from "@/lib/roles";
import { getRules, hour, WEEKDAYS } from "@/lib/rules";
import { requireRoles, type Session } from "@/lib/session";
import { addComputer, removeComputer, saveKeptRooms } from "./computer-actions";
import { BookingPageSettings } from "./online";
import { addRole, addStaff, saveHotel, saveLimits, saveTimes, setStaffStatus } from "./actions";

export const metadata: Metadata = { title: "Settings" };

const TABS = {
  hotel: "Hotel",
  features: "Features",
  times: "Times and rules",
  online: "Booking page",
  computers: "Computers",
  users: "Users",
} as const;
type Tab = keyof typeof TABS;
const isTab = (tab: string | undefined): tab is Tab => tab !== undefined && tab in TABS;
const BOX = "rounded-xl border border-border bg-background p-5";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await requireRoles(OWNER);
  const [{ tab }, settings] = await Promise.all([searchParams, getSettings()]);
  const open: Tab = isTab(tab) ? tab : "hotel";
  return (
    <>
      <PageHeader title="Settings" description={settings.orgName} />
      {demoInstance() ? (
        <Alert tone="info" className="mb-6">
          You can look at every setting here. Saving them is turned off in the demo.
        </Alert>
      ) : null}
      <TabLinks
        label="Settings"
        className="mb-6"
        tabs={Object.entries(TABS).map(([key, label]) => ({
          href: key === "hotel" ? "/settings" : `/settings?tab=${key}`,
          label,
          active: key === open,
        }))}
      />
      {open === "hotel" ? (
        <Hotel />
      ) : open === "features" ? (
        <Features />
      ) : open === "times" ? (
        <Times />
      ) : open === "online" ? (
        <BookingPageSettings />
      ) : open === "computers" ? (
        <Computers />
      ) : (
        <Users session={session} />
      )}
    </>
  );
}

async function Hotel() {
  const settings = await getSettings();
  return (
    <ActionForm
      action={saveHotel}
      resetOnSuccess={false}
      aria-label="Hotel"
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
      </div>
      <p className="text-[15px] text-muted">
        The name, address and phone are on every bill, receipt and invoice.
      </p>
      <SubmitButton variant="accent" size="lg" className="self-start">
        Save
      </SubmitButton>
    </ActionForm>
  );
}

const ICONS: Record<FeatureId, React.ReactElement> = {
  online_booking: <Smartphone />,
  booking_deposit: <Wallet />,
  whatsapp: <MessageCircle />,
  sms: <MessageSquareText />,
  offline_walk_ins: <BedDouble />,
  id_numbers: <ShieldCheck />,
  restaurant: <UtensilsCrossed />,
  repairs: <Wrench />,
  lost_found: <KeyRound />,
  companies: <Building2 />,
  halls: <PartyPopper />,
};

async function Features() {
  const { states } = await getFeatures();
  const demo = Boolean(demoInstance());
  const group = (name: (typeof FEATURE_GROUPS)[number]) => (
    <Panel key={name} id={`features-${name.toLowerCase()}`} title={name}>
      <Lines>
        {FEATURE_IDS.filter((id) => FEATURES[id].group === name).map((id) => (
          <li key={id} className="flex items-center gap-3 py-3">
            <span className="hidden sm:inline-flex">
              <Tile tone={states[id] === "ask" ? "mute" : "tint"}>{ICONS[id]}</Tile>
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{FEATURES[id].label}</p>
              <p className="text-sm text-muted">{FEATURES[id].detail}</p>
            </div>
            {states[id] === "ask" ? (
              <a
                href={`${website().href.replace(/\/software$/, "")}/contact?product=hotel`}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Ask Corex
                <span className="sr-only"> about {FEATURES[id].label} (opens a new tab)</span>
              </a>
            ) : (
              <FeatureSwitch
                id={id}
                label={FEATURES[id].label}
                on={states[id] === "on"}
                disabled={demo || states[id] === "blocked"}
              />
            )}
          </li>
        ))}
      </Lines>
    </Panel>
  );
  const [guests, ...others] = FEATURE_GROUPS;
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-6">
        {group(guests)}
        <Panel id="features-included" title="Always included">
          <ul className="grid gap-x-4 gap-y-3 md:grid-cols-2">
            {ALWAYS_INCLUDED.map((name) => (
              <li key={name} className="flex items-center gap-2.5">
                <Check aria-hidden="true" className="size-[18px] shrink-0 text-primary" />
                {name}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        {others.map(group)}
        <Note icon={<Lock />}>
          Switching a feature off hides it for everyone. Nothing is deleted, and it all comes back
          when you switch it on again.
        </Note>
      </div>
    </div>
  );
}

async function Times() {
  const rules = await getRules();
  const number = { type: "number", inputMode: "numeric" } as const;
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <Panel
        id="times"
        title="Times"
        caption="They count for every guest who checks in from now on"
      >
        <ActionForm action={saveTimes} resetOnSuccess={false} aria-label="Times">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField name="check_in_from" label="Check-in from" required>
              <Input type="time" defaultValue={hour(rules.check_in_from)} />
            </FormField>
            <FormField name="check_out_until" label="Check-out until" required>
              <Input type="time" defaultValue={hour(rules.check_out_until)} />
            </FormField>
            <FormField name="late_until" label="Late check-out until" required>
              <Input type="time" defaultValue={hour(rules.late_until)} />
            </FormField>
            <FormField
              name="late_percent"
              label="Price of a late check-out"
              hint="Percent of a night. 0 is free."
              required
            >
              <Input {...number} min={0} max={100} defaultValue={rules.late_percent} />
            </FormField>
            <FormField
              name="day_starts"
              label="A new day starts at"
              hint="A guest who arrives earlier pays for the night before."
              required
            >
              <Input type="time" defaultValue={hour(rules.day_starts)} />
            </FormField>
            <FormField name="day_use_hours" label="Day use, hours" required>
              <Input {...number} min={1} max={12} defaultValue={rules.day_use_hours} />
            </FormField>
            <FormField
              name="free_cancel_days"
              label="Free to cancel, days before"
              hint="After that the first night is not given back."
              required
            >
              <Input {...number} min={0} max={60} defaultValue={rules.free_cancel_days} />
            </FormField>
          </div>
          <fieldset className="flex flex-col gap-1">
            <legend className="text-[15px] font-semibold">Nights with the weekend price</legend>
            <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3">
              {WEEKDAYS.map((day, i) => (
                <Tick
                  key={day}
                  name="weekend"
                  value={String(i)}
                  label={day}
                  defaultChecked={rules.weekend_days.includes(i)}
                />
              ))}
            </div>
          </fieldset>
          <SubmitButton className="self-start">Save the times</SubmitButton>
        </ActionForm>
      </Panel>
      <Panel
        id="limits"
        title="Who may decide what"
        caption="Above these limits somebody else has to approve"
      >
        <ActionForm action={saveLimits} resetOnSuccess={false} aria-label="Limits">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField name="front_discount" label="Front desk, discount in %" required>
              <Input {...number} min={0} max={100} defaultValue={rules.front_discount_percent} />
            </FormField>
            <FormField name="manager_discount" label="Manager, discount in %" required>
              <Input {...number} min={0} max={100} defaultValue={rules.manager_discount_percent} />
            </FormField>
            <FormField name="expense_usd" label="Manager, expense in US$" required>
              <Input
                inputMode="decimal"
                defaultValue={String(rules.manager_expense_usd_minor / 100)}
              />
            </FormField>
            <FormField name="expense_lrd" label="Manager, expense in L$" required>
              <Input
                inputMode="decimal"
                defaultValue={String(rules.manager_expense_lrd_minor / 100)}
              />
            </FormField>
            <FormField
              name="tax_percent"
              label="Tax on rooms in %"
              hint="0 is off. Ask your accountant which rate you need."
              required
            >
              <Input inputMode="decimal" defaultValue={String(rules.tax_percent)} />
            </FormField>
            <FormField name="tax_name" label="Name of the tax" hint="As it is on the bill.">
              <Input defaultValue={rules.tax_name} maxLength={30} />
            </FormField>
          </div>
          <SubmitButton className="self-start">Save the limits</SubmitButton>
        </ActionForm>
      </Panel>
    </div>
  );
}

/** The computers that go on working without internet (HOT-12). */
async function Computers() {
  const { supabase } = await requireRoles(OWNER);
  const [list, rules, { timezone }, on] = await Promise.all([
    supabase.rpc("computers").then(rows),
    getRules(),
    getSettings(),
    getFeatures().then((f) => f.on.has("offline_walk_ins")),
  ]);
  const here = list.find((c) => c.mine);
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <Panel
        id="computers"
        title="Front desk computers"
        caption="They keep the list of today and go on working without internet"
      >
        <div className="flex flex-col gap-5">
          {list.length === 0 ? (
            <p className="text-[15px] text-ink-soft">
              There is none yet. Without one, the front desk stops when the internet stops.
            </p>
          ) : (
            <Lines>
              {list.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {c.name}
                      {c.mine ? <Badge variant="brand">This computer</Badge> : null}
                    </p>
                    <p className="text-sm text-ink-soft">
                      Receipts D{c.number}, last heard on {shortDay(c.seen_at.slice(0, 10))} at{" "}
                      {clockTime(c.seen_at, timezone)}
                      {c.waiting > 0 ? `, ${c.waiting} not sent yet` : ""}
                    </p>
                    {c.kept.length > 0 ? (
                      <p className="text-sm text-ink-soft">
                        Keeps for tonight: {c.kept.join(", ")}
                      </p>
                    ) : null}
                  </div>
                  <ConfirmAction
                    action={removeComputer}
                    fields={{ id: c.id }}
                    triggerLabel={
                      <>
                        Remove<span className="sr-only"> {c.name}</span>
                      </>
                    }
                    title={`Remove ${c.name}?`}
                    description={
                      c.waiting > 0
                        ? "Work on it is not sent yet. It will wait for the Manager when it arrives. The rooms it keeps are free again."
                        : "Do this when it is sold, broken or stolen. It gets no list any more, and the rooms it keeps are free again."
                    }
                    confirmLabel="Remove"
                  />
                </li>
              ))}
            </Lines>
          )}
          {here ? null : (
            <ActionForm action={addComputer} aria-label="Front desk computer">
              <FormField
                name="name"
                label="Name of this computer"
                hint="Only for a computer that stays at the front desk. Do this on that computer."
                required
              >
                <Input maxLength={60} autoComplete="off" placeholder="Front desk" />
              </FormField>
              <SubmitButton className="self-start">Make this a front desk computer</SubmitButton>
            </ActionForm>
          )}
        </div>
      </Panel>
      <div className="flex min-w-0 flex-col gap-6">
        <Panel
          id="kept"
          title="Rooms for walk-in guests"
          caption="Each front desk computer keeps a few free rooms for tonight"
        >
          {on ? (
            <ActionForm
              action={saveKeptRooms}
              resetOnSuccess={false}
              aria-label="Rooms for walk-in guests"
            >
              <FormField
                name="count"
                label="Rooms for each computer"
                hint="Empty: 1 for every 12 rooms you have. 0: none."
              >
                <Input
                  type="number"
                  min={0}
                  max={50}
                  inputMode="numeric"
                  defaultValue={rules.kept_rooms ?? ""}
                />
              </FormField>
              <SubmitButton className="self-start">Save the rooms</SubmitButton>
            </ActionForm>
          ) : (
            <p className="text-[15px] text-ink-soft">
              This feature is switched off. Without internet the front desk can check in guests who
              have a booking, and nobody else.
            </p>
          )}
        </Panel>
        <Note icon={<Lock />}>
          The list has names, phone numbers, rooms and bills of guests who are here or come soon. It
          never has ID numbers. It is removed when somebody signs out.
        </Note>
      </div>
    </div>
  );
}

async function Users({ session: { supabase, member } }: { session: Session }) {
  const memberships = rows(
    await supabase
      .from("memberships")
      .select("user_id, role, status, display_name")
      .order("display_name")
      .order("role")
      .limit(1000),
  );
  const people = [...new Map(memberships.map((m) => [m.user_id, m.display_name]))];
  return (
    <div className="flex max-w-5xl flex-col gap-8">
      <HotelTable label="Users">
        <Head columns={["Name", "Role", "Access", { label: "Actions", hidden: true }]} />
        <tbody>
          {memberships.map((m) => {
            const active = m.status === "active";
            const own = m.user_id === member.userId;
            return (
              <tr key={`${m.user_id}-${m.role}`}>
                <Cell className="font-semibold">{m.display_name}</Cell>
                <Cell>{roleLabel([m.role])}</Cell>
                <Cell>
                  <Badge variant={active ? "brand" : "danger"}>
                    {active ? "Active" : "Suspended"}
                  </Badge>
                </Cell>
                <Cell>
                  <div className="flex flex-wrap justify-end gap-2">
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
                </Cell>
              </tr>
            );
          })}
        </tbody>
      </HotelTable>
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
