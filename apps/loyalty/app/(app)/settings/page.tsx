import { ConfirmAction } from "@corex/product/components/confirm-action";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { TabLinks } from "@corex/ui/components/tab-links";
import { Textarea } from "@corex/ui/components/textarea";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import type { Metadata } from "next";
import type * as React from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { BUSINESS_ICON } from "@/components/business-icon";
import { BUSINESS, BUSINESS_KINDS } from "@/lib/business";
import { demoInstance } from "@/lib/demo";
import { KIND_LABEL, PLACEHOLDERS } from "@/lib/messages";
import { MESSAGE_KINDS, type Options, readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { OWNER, roleLabel } from "@/lib/roles";
import { requireRoles, type Session } from "@/lib/session";
import { smsSender } from "@corex/product/sms";
import { addStaff, saveBusiness, saveMessages, setStaffStatus } from "./actions";

export const metadata: Metadata = { title: "Settings" };

const TABS = { business: "Business", messages: "Messages", staff: "Staff" } as const;

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await requireRoles(OWNER);
  const { tab } = await searchParams;
  const open = tab === "staff" || tab === "messages" ? tab : "business";
  const settings = await getSettings();
  const options = readOptions(settings.config);
  return (
    <>
      <PageHeader title="Settings" description="Your business, and the words guests see." />
      {demoInstance() ? (
        <Alert tone="info" className="mb-6">
          You can look at every setting here. Saving them is turned off in the demo.
        </Alert>
      ) : null}
      <TabLinks
        label="Settings"
        className="mb-6"
        tabs={Object.entries(TABS).map(([key, label]) => ({
          href: key === "business" ? "/settings" : `/settings?tab=${key}`,
          label,
          active: key === open,
        }))}
      />
      {open === "business" ? (
        <Business settings={settings} options={options} />
      ) : open === "messages" ? (
        <Messages options={options} />
      ) : (
        <Staff session={session} staffWord={options.words.staff} />
      )}
    </>
  );
}

const FEATURES = [
  ["assistant", "Menu assistant", "Guests ask about what you sell and get an answer at once."],
  ["ratings", "Ratings", "Guests rate a visit, and you read it first."],
  ["invitations", "Bring a friend", "Guests get a treat when a friend joins and comes."],
] as const;

function Business({
  settings,
  options,
}: {
  settings: Awaited<ReturnType<typeof getSettings>>;
  options: Options;
}) {
  return (
    <ActionForm
      action={saveBusiness}
      resetOnSuccess={false}
      aria-label="Business"
      className="max-w-4xl gap-6"
    >
      <Box id="kind" title="What kind of business is it?">
        <p className="-mt-2 text-[15px] text-muted">
          Corex changes the words and the picture on the stamps. The card works the same everywhere.
        </p>
        <div role="radiogroup" aria-labelledby="kind" className="grid gap-3 sm:grid-cols-2">
          {BUSINESS_KINDS.map((kind) => (
            <label
              key={kind}
              htmlFor={`kind-${kind}`}
              className="flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border border-border px-4 py-3 hover:border-border-strong has-checked:border-primary has-checked:bg-tint"
            >
              <input
                type="radio"
                id={`kind-${kind}`}
                name="business"
                value={kind}
                defaultChecked={options.business === kind}
                className="size-5 shrink-0 accent-primary"
              />
              <span aria-hidden="true" className="shrink-0 text-primary [&_svg]:size-6">
                {BUSINESS_ICON[kind]}
              </span>
              <span className="min-w-0 font-semibold">
                {BUSINESS[kind].label}
                <span className="block text-sm font-normal text-ink-soft">
                  {BUSINESS[kind].uses}
                </span>
              </span>
            </label>
          ))}
        </div>
      </Box>
      <Box id="details" title="Business details">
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
          <FormField
            name="base_currency"
            label="Currency"
            hint="It cannot change after the first stamp."
          >
            <Select defaultValue={settings.baseCurrency}>
              <option value="USD">US dollars (USD)</option>
              <option value="LRD">Liberian dollars (LRD)</option>
            </Select>
          </FormField>
          <FormField
            name="google_review_url"
            label="Google review link"
            hint="Guests see this button after every rating, good or bad."
            className="sm:col-span-2"
          >
            <Input
              type="url"
              defaultValue={options.google_review_url ?? ""}
              placeholder="https://g.page/r/..."
            />
          </FormField>
        </div>
      </Box>
      <Box id="features" title="What guests can use">
        <ul className="flex flex-col divide-y divide-border-subtle">
          {FEATURES.map(([name, label, detail]) => (
            <li key={name}>
              <label
                htmlFor={name}
                className="flex min-h-14 cursor-pointer items-center gap-3 py-2.5 font-semibold"
              >
                <input
                  type="checkbox"
                  id={name}
                  name={name}
                  defaultChecked={options[name]}
                  className="size-[22px] shrink-0 accent-primary"
                />
                <span className="min-w-0">
                  {label}
                  <span className="block text-sm font-normal text-ink-soft">{detail}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </Box>
      <SubmitButton variant="accent" size="lg" className="self-start">
        Save
      </SubmitButton>
    </ActionForm>
  );
}

function Messages({ options }: { options: Options }) {
  const connected = smsSender() !== null;
  return (
    <ActionForm
      action={saveMessages}
      resetOnSuccess={false}
      aria-label="Messages"
      className="max-w-4xl gap-6"
    >
      <Box id="words" title="What the messages say">
        <p className="-mt-2 text-[15px] text-muted">
          Words in [brackets] are filled in for each guest. A link to stop messages is added at the
          end.
        </p>
        {MESSAGE_KINDS.map((kind) => (
          <FormField
            key={kind}
            name={`wording_${kind}`}
            label={KIND_LABEL[kind]}
            hint={`You can use ${PLACEHOLDERS[kind].map((p) => `[${p}]`).join(", ")}.`}
            required
          >
            <Textarea rows={3} maxLength={400} defaultValue={options[`wording_${kind}`]} />
          </FormField>
        ))}
      </Box>
      <Box id="sms" title="Text messages (SMS)">
        {connected ? (
          <label
            htmlFor="sms_auto"
            className="flex min-h-14 cursor-pointer items-center gap-3 font-semibold"
          >
            <input
              type="checkbox"
              id="sms_auto"
              name="sms_auto"
              defaultChecked={options.sms_auto}
              className="size-[22px] shrink-0 accent-primary"
            />
            <span className="min-w-0">
              Send texts by themselves every morning
              <span className="block text-sm font-normal text-ink-soft">
                Only to guests who agreed, one a week at most. Your SMS provider charges for each
                text.
              </span>
            </span>
          </label>
        ) : (
          <p className="-mt-2 text-[15px] text-ink-soft">
            Not connected. Corex can connect your own SMS account, and these messages go out by
            themselves. Until then you send them on WhatsApp from the Messages page, for free.
          </p>
        )}
      </Box>
      <SubmitButton variant="accent" size="lg" className="self-start">
        Save
      </SubmitButton>
    </ActionForm>
  );
}

async function Staff({
  session: { supabase, member },
  staffWord,
}: {
  session: Session;
  staffWord: string;
}) {
  const members = rows(
    await supabase
      .from("memberships")
      .select("user_id, role, status, display_name")
      .order("display_name")
      .order("role"),
  );
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <TableScroll label="Staff">
        <Table>
          <thead>
            <tr>
              <Th>Name</Th>
              <Th>Role</Th>
              <Th>Access</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => {
              const active = m.status === "active";
              return (
                <tr key={`${m.user_id}-${m.role}`}>
                  <Td className="font-semibold">{m.display_name}</Td>
                  <Td>{roleLabel([m.role], staffWord)}</Td>
                  <Td>
                    <Badge variant={active ? "brand" : "danger"}>
                      {active ? "Active" : "Suspended"}
                    </Badge>
                  </Td>
                  <Td className="text-right">
                    {m.user_id === member.userId ? null : (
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
                            <span className="sr-only"> {m.display_name}</span>
                          </>
                        }
                        title={`${active ? "Suspend" : "Restore"} ${m.display_name}?`}
                        description={
                          active
                            ? "They lose access at once, even if signed in. Their stamps stay."
                            : "They can sign in again with their existing password."
                        }
                        confirmLabel={active ? "Suspend" : "Restore"}
                        variant={active ? "danger" : "primary"}
                      />
                    )}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </TableScroll>
      <ActionForm
        action={addStaff}
        resetOnSuccess={false}
        aria-label="Add a staff member"
        className="rounded-xl border border-border bg-background p-5"
      >
        <h2 className="text-lg font-bold">Add a staff member</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField name="display_name" label="Name" required>
            <Input maxLength={80} />
          </FormField>
          <FormField name="email" label="Email" required>
            <Input type="email" />
          </FormField>
          <FormField name="role" label="Role" required>
            <Select defaultValue="waiter">
              <option value="waiter">{staffWord}</option>
              <option value="manager">Manager</option>
              <option value="owner">Owner</option>
            </Select>
          </FormField>
        </div>
        <p className="text-sm text-muted">
          A {staffWord.toLowerCase()} adds stamps and gives rewards. A manager also sees guests,
          ratings and reports. Only an owner changes the card and these settings.
        </p>
        <SubmitButton className="self-start">Create the account</SubmitButton>
      </ActionForm>
    </div>
  );
}

function Box({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-4 rounded-xl border border-border bg-background p-5"
    >
      <h2 id={id} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}
