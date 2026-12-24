import { website } from "@corex/product/demo";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { TabLinks } from "@corex/ui/components/tab-links";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { Textarea } from "@corex/ui/components/textarea";
import {
  BedDouble,
  Check,
  ClipboardList,
  FlaskConical,
  IdCard,
  MessageCircle,
  MessageSquareText,
  Pill,
  ReceiptText,
  ShoppingBag,
  Smartphone,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type * as React from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { FeatureSwitch } from "@/components/feature-switch";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { demoInstance } from "@/lib/demo";
import { getFeatures } from "@/lib/feature-state";
import {
  ALWAYS_INCLUDED,
  FEATURE_GROUPS,
  FEATURE_IDS,
  type FeatureId,
  FEATURES,
} from "@/lib/features";
import { money } from "@corex/product/format";
import { getSettings } from "@/lib/org";
import { rows } from "@corex/product/queries";
import { ADMIN, ROLE_DETAIL, ROLE_LABEL, type Role, rolesFor } from "@/lib/roles";
import { requireRoles, type Session } from "@/lib/session";
import {
  addService,
  createUser,
  setConsultationFee,
  saveSettings,
  setMembershipStatus,
  setServiceActive,
  setServicePrice,
} from "./actions";

import { BookingSettings } from "./booking";
import { WardSettings } from "./wards";

export const metadata: Metadata = { title: "Settings" };

const panel = "max-w-3xl rounded-xl border border-border bg-background p-5";

const TABS = {
  center: "Center",
  features: "Features",
  booking: "Online booking",
  wards: "Wards and beds",
  prices: "Price list",
  users: "Users",
} as const;
type Tab = keyof typeof TABS;

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await requireRoles(ADMIN);
  const [{ tab }, { states }] = await Promise.all([searchParams, getFeatures()]);
  // A center that did not buy online booking or wards has nothing to set up for them.
  const tabs = Object.entries(TABS).filter(
    ([key]) =>
      (key !== "booking" || states.online_booking !== "ask") &&
      (key !== "wards" || states.wards !== "ask"),
  );
  const open = (tabs.find(([key]) => key === tab)?.[0] ?? "center") as Tab;
  const settings = await getSettings();
  // The demo shows the center, its features and users read-only (SPEC.md 11.3).
  const demo = demoInstance() !== null;
  return (
    <>
      <PageHeader title="Settings" description={settings.orgName} />
      <TabLinks
        label="Settings"
        className="mb-6"
        tabs={tabs.map(([key, label]) => ({
          href: key === "center" ? "/settings" : `/settings?tab=${key}`,
          label,
          active: key === open,
        }))}
      />
      {demo && open !== "prices" ? (
        <Alert tone="info" className="mb-6 max-w-3xl">
          You can look at everything here. Changing it is turned off in the demo.
        </Alert>
      ) : null}
      {open === "center" ? (
        <Center />
      ) : open === "features" ? (
        <Features session={session} demo={demo} />
      ) : open === "booking" ? (
        <BookingSettings session={session} demo={demo} />
      ) : open === "wards" ? (
        <WardSettings session={session} on={states.wards === "on"} demo={demo} />
      ) : open === "prices" ? (
        <Prices session={session} />
      ) : (
        <Users session={session} demo={demo} />
      )}
    </>
  );
}

async function Center() {
  const settings = await getSettings();
  return (
    <ActionForm
      action={saveSettings}
      resetOnSuccess={false}
      aria-label="Organization settings"
      className={panel}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="org_name" label="Organization name" required>
          <Input defaultValue={settings.orgName} />
        </FormField>
        <FormField name="phone" label="Phone">
          <Input type="tel" defaultValue={settings.phone ?? ""} />
        </FormField>
        <FormField name="email" label="Email">
          <Input type="email" defaultValue={settings.email ?? ""} />
        </FormField>
        <FormField name="address" label="Address">
          <Input defaultValue={settings.address ?? ""} />
        </FormField>
      </div>
      <FormField name="letterhead_text" label="Letterhead line">
        <Textarea rows={2} defaultValue={settings.letterheadText ?? ""} />
      </FormField>
      <div>
        <SubmitButton>Save settings</SubmitButton>
      </div>
    </ActionForm>
  );
}

const ICONS: Record<FeatureId, React.ReactElement> = {
  online_booking: <Smartphone />,
  booking_deposit: <Wallet />,
  patient_cards: <IdCard />,
  whatsapp_reminders: <MessageCircle />,
  sms_messages: <MessageSquareText />,
  lab_tests: <FlaskConical />,
  treatment_plans: <ClipboardList />,
  wards: <BedDouble />,
  pharmacy: <Pill />,
  consultation_fee_first: <ReceiptText />,
  product_sales: <ShoppingBag />,
};

async function Features({ session: { supabase }, demo }: { session: Session; demo: boolean }) {
  const [{ states }, services, rules] = await Promise.all([
    getFeatures(),
    supabase
      .from("services")
      .select("id, name, price_minor, currency")
      .eq("active", true)
      .eq("kind", "service")
      .order("name")
      .then(rows),
    supabase.from("clinic_rules").select("consultation_service_id").maybeSingle().then(rows),
  ]);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 xl:grid-cols-2">
        {FEATURE_GROUPS.map((group) => (
          <Panel key={group} id={`features-${group.toLowerCase()}`} title={group}>
            <ul className="-my-3 flex flex-col divide-y divide-border">
              {FEATURE_IDS.filter((id) => FEATURES[id].group === group).map((id) => (
                <li key={id} className="flex items-center gap-3 py-3">
                  <span
                    aria-hidden="true"
                    className="hidden size-11 shrink-0 items-center justify-center rounded-xl bg-tint text-primary sm:inline-flex [&_svg]:size-[22px]"
                  >
                    {ICONS[id]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{FEATURES[id].label}</span>
                    <span className="block text-sm text-muted">{FEATURES[id].detail}</span>
                  </span>
                  {states[id] === "ask" ? (
                    <a
                      href={`${website().href.replace(/\/software$/, "")}/contact?product=clinic`}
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
            </ul>
          </Panel>
        ))}
        {states.consultation_fee_first === "ask" ? null : (
          <Panel
            id="consultation-fee"
            title="Consultation fee"
            caption="What a patient pays before seeing the doctor, while Consultation fee first is on."
          >
            {services.length === 0 ? (
              <p className="text-muted">Add the consultation to the price list first.</p>
            ) : (
              <ActionForm
                action={setConsultationFee}
                resetOnSuccess={false}
                aria-label="Consultation fee"
              >
                <FormField name="service_id" label="Service from the price list" required>
                  <Select defaultValue={rules?.consultation_service_id ?? ""} disabled={demo}>
                    <option value="" disabled>
                      Choose a service
                    </option>
                    {services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}, {money(s.price_minor, s.currency)}
                      </option>
                    ))}
                  </Select>
                </FormField>
                {demo ? null : (
                  <div>
                    <SubmitButton variant="secondary">Save the fee</SubmitButton>
                  </div>
                )}
              </ActionForm>
            )}
          </Panel>
        )}
        <Panel id="features-included" title="Always included">
          <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {ALWAYS_INCLUDED.map((name) => (
              <li key={name} className="flex items-center gap-2.5">
                <Check aria-hidden="true" className="size-[18px] shrink-0 text-primary" />
                {name}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <p className="max-w-3xl text-[15px] text-ink-soft">
        Switching a feature off hides it for everyone. Nothing is deleted: old records can still be
        read, and everything comes back when you switch it on again.
      </p>
    </div>
  );
}

const KINDS = {
  service: "Service",
  product: "Product",
  lab: "Lab test",
  night: "Night in a ward",
} as const;

async function Prices({ session: { supabase } }: { session: Session }) {
  const [settings, { on }, services] = await Promise.all([
    getSettings(),
    getFeatures(),
    supabase
      .from("services")
      .select("id, name, code, price_minor, currency, active, kind")
      .order("name")
      .then(rows),
  ]);
  const offered = services.filter((s) => s.active);
  return (
    <div className="flex flex-col gap-6">
      {on.has("lab_tests") ? (
        <Link
          className="inline-flex min-h-11 items-center self-start font-semibold text-primary underline"
          href="/lab/tests"
        >
          What each lab test measures, with its normal values
        </Link>
      ) : null}
      {services.length === 0 ? (
        <p className="text-muted">No services yet.</p>
      ) : (
        <TableScroll label="Price list">
          <Table>
            <thead>
              <tr>
                <Th>Service</Th>
                <Th>Code</Th>
                <Th>Kind</Th>
                <Th className="text-right">Price</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {services.map((s) => (
                <tr key={s.id}>
                  <Td className="font-semibold">
                    {s.name}
                    {s.active ? null : (
                      <Badge variant="neutral" className="ml-2">
                        Hidden
                      </Badge>
                    )}
                  </Td>
                  <Td>{s.code}</Td>
                  <Td>{KINDS[s.kind as keyof typeof KINDS] ?? KINDS.service}</Td>
                  <Td className="text-right whitespace-nowrap">
                    {money(s.price_minor, s.currency)}
                  </Td>
                  <Td className="text-right">
                    <ConfirmAction
                      action={setServiceActive}
                      fields={{ id: s.id, active: s.active ? "false" : "true" }}
                      triggerLabel={s.active ? `Hide ${s.name}` : `Offer ${s.name} again`}
                      title={s.active ? `Hide ${s.name}?` : `Offer ${s.name} again?`}
                      description={
                        s.active
                          ? "New bills cannot use it. Past bills and reports keep it."
                          : "New bills can use it again."
                      }
                      confirmLabel={s.active ? "Hide" : "Offer again"}
                      variant={s.active ? "danger" : "primary"}
                    />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
      <ActionForm action={addService} aria-label="Add a service" className={panel}>
        <h2 className="text-lg font-bold">Add to the price list</h2>
        <div className="grid gap-4 sm:grid-cols-6 sm:*:col-span-2 sm:[&>:nth-child(-n+2)]:col-span-3">
          <FormField name="name" label="Name" required>
            <Input autoComplete="off" />
          </FormField>
          <FormField name="code" label="Code" required>
            <Input autoComplete="off" />
          </FormField>
          <FormField name="kind" label="Kind" required>
            <Select defaultValue="service">
              {Object.entries(KINDS)
                .filter(([value]) => value !== "night" || on.has("wards"))
                .map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
            </Select>
          </FormField>
          <FormField name="currency" label="Currency" required>
            <Select defaultValue={settings.baseCurrency}>
              <option value="USD">USD</option>
              <option value="LRD">LRD</option>
            </Select>
          </FormField>
          <FormField name="price" label="Price" required>
            <Input inputMode="decimal" autoComplete="off" />
          </FormField>
        </div>
        <div>
          <SubmitButton variant="secondary">Add to the price list</SubmitButton>
        </div>
      </ActionForm>
      {offered.length ? (
        <ActionForm action={setServicePrice} aria-label="Change a price" className={panel}>
          <h2 className="text-lg font-bold">Change a price</h2>
          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <FormField name="id" label="Service" required>
              <Select defaultValue="">
                <option value="">Choose a service</option>
                {offered.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.currency})
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField name="price" label="New price" required>
              <Input inputMode="decimal" autoComplete="off" />
            </FormField>
          </div>
          <div>
            <SubmitButton variant="secondary">Save price</SubmitButton>
          </div>
        </ActionForm>
      ) : null}
    </div>
  );
}

async function Users({ session: { supabase, member }, demo }: { session: Session; demo: boolean }) {
  const [members, { on }] = await Promise.all([
    supabase
      .from("memberships")
      .select("user_id, role, status, display_name")
      .order("display_name")
      .then(rows),
    getFeatures(),
  ]);
  const offered = rolesFor(on);
  return (
    <div className="flex flex-col gap-6">
      <TableScroll label="Users">
        <Table>
          <thead>
            <tr>
              <Th>Name</Th>
              <Th>Role</Th>
              <Th>Status</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={`${m.user_id}-${m.role}`}>
                <Td className="font-semibold">{m.display_name}</Td>
                <Td>{ROLE_LABEL[m.role as Role] ?? m.role}</Td>
                <Td>
                  <Badge variant={m.status === "active" ? "brand" : "danger"}>
                    {m.status === "active" ? "Active" : "Suspended"}
                  </Badge>
                </Td>
                <Td className="text-right">
                  {demo || m.user_id === member.userId ? null : (
                    <ConfirmAction
                      action={setMembershipStatus}
                      fields={{
                        user_id: m.user_id,
                        role: m.role,
                        status: m.status === "active" ? "suspended" : "active",
                      }}
                      triggerLabel={
                        m.status === "active"
                          ? `Suspend ${m.display_name}`
                          : `Restore ${m.display_name}`
                      }
                      title={
                        m.status === "active"
                          ? `Suspend ${m.display_name}?`
                          : `Restore ${m.display_name}?`
                      }
                      description={
                        m.status === "active"
                          ? "They lose access at once, even if signed in. Their records stay."
                          : "They can sign in again with their existing password."
                      }
                      confirmLabel={m.status === "active" ? "Suspend" : "Restore"}
                      variant={m.status === "active" ? "danger" : "primary"}
                    />
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>
      {demo ? null : (
        <ActionForm
          action={createUser}
          resetOnSuccess={false}
          aria-label="Add a user"
          className={panel}
        >
          <h2 className="text-lg font-bold">Add a user</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField name="display_name" label="Name" required>
              <Input />
            </FormField>
            <FormField name="email" label="Email" required>
              <Input type="email" />
            </FormField>
            <FormField name="role" label="Role" required>
              <Select defaultValue="">
                <option value="">Choose a role</option>
                {offered.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <dl className="grid gap-x-6 gap-y-2 text-[15px] sm:grid-cols-2">
            {offered.map((r) => (
              <div key={r}>
                <dt className="font-semibold">{ROLE_LABEL[r]}</dt>
                <dd className="text-sm text-muted">{ROLE_DETAIL[r]}</dd>
              </div>
            ))}
          </dl>
          <div>
            <SubmitButton>Create account</SubmitButton>
          </div>
        </ActionForm>
      )}
    </div>
  );
}
