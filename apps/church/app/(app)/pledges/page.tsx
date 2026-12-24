import type { Currency } from "@corex/core/money";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money, todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { Select } from "@corex/ui/components/select";
import { TabLinks } from "@corex/ui/components/tab-links";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { Check, MessageCircle, Plus, Target } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { FormField } from "@/components/action-form";
import { BranchField } from "@/components/branch-field";
import { FormDialog } from "@/components/form-dialog";
import { MemberPicker } from "@/components/member-picker";
import { Meter } from "@/components/meter";
import { Panel } from "@/components/panel";
import { type Branches, getBranches } from "@/lib/branches";
import { shortDay } from "@/lib/door";
import { CURRENCY_NAME, type GivingType, inOrder, typed } from "@/lib/giving";
import { moneyAccess } from "@/lib/giving-access";
import { givingTypes } from "@/lib/giving-data";
import { getSettings } from "@/lib/org";
import {
  type Campaign,
  type CampaignRow,
  campaigns,
  campaignTime,
  percent,
  type Pledge,
} from "@/lib/spending";
import { cancelPledge, finishCampaign, saveCampaign, savePledge } from "./actions";

export const metadata: Metadata = { title: "Pledges" };

/** Pledges: what was promised, what was given since, and what is left (CHU-12). */
export default async function PledgesPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; page?: string }>;
}) {
  const access = await moneyAccess();
  const { supabase } = access;
  const [settings, branches, params, types, list] = await Promise.all([
    getSettings(),
    getBranches(),
    searchParams,
    givingTypes(supabase),
    supabase.rpc("campaign_list").then(rows),
  ]);
  const today = todayIso(settings.timezone);
  const all = campaigns(list as CampaignRow[]).filter(
    (c) => !branches.current || c.branch_id === branches.current.id,
  );
  const running = all.filter((c) => !c.finished_on);
  const finished = all.filter((c) => c.finished_on);
  const chosen = all.find((c) => c.id === params.show);
  const showFinished = !chosen && finished.length > 0 && params.show === "finished";
  const campaign = showFinished ? undefined : (chosen ?? running[0]);
  const page = pageFrom(params.page);
  const found =
    campaign && access.givers
      ? await supabase
          .rpc("pledge_list", { p_campaign: campaign.id }, { count: "exact" })
          .order("name")
          .order("id")
          .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
      : null;
  // A page past the end is an empty list, not a fault.
  if (found?.error && found.error.code !== "PGRST103") throw new Error(found.error.message);
  const pledges = (found?.data ?? []) as Pledge[];
  const currencies = inOrder(settings.enabledCurrencies);
  const branchName = (id: string) =>
    branches.several && !branches.current
      ? (branches.all.find((b) => b.id === id)?.name ?? "")
      : "";
  const label = (c: Campaign) => [c.name, branchName(c.branch_id)].filter(Boolean).join(", ");
  const newCampaign = (accent: boolean) => (
    <CampaignForm types={types} branches={branches} today={today} accent={accent} />
  );
  const open = campaign && !campaign.finished_on;
  return (
    <>
      <PageHeader
        title={campaign?.name ?? "Pledges"}
        description={
          campaign
            ? [
                `${campaign.people} ${campaign.people === 1 ? "person" : "people"} promised`,
                campaignTime(campaign),
                branchName(campaign.branch_id),
              ]
                .filter(Boolean)
                .join(", ")
            : "What members promise for something special, and what they gave since."
        }
        actions={
          <>
            {newCampaign(!(open && access.treasurer))}
            {open && access.treasurer ? (
              <FormDialog
                trigger={
                  <>
                    <Plus aria-hidden="true" />
                    Add a pledge
                  </>
                }
                variant="accent"
                title="Add a pledge"
                description={`For ${campaign.name}. What they give for ${campaign.type.toLowerCase()} is taken off by itself.`}
                action={savePledge}
                submit="Save and next"
                keepOpen
              >
                <input type="hidden" name="id" value={randomUUID()} />
                <input type="hidden" name="campaign" value={campaign.id} />
                <MemberPicker name="member" label="Member" />
                <PledgeAmount currencies={currencies} />
              </FormDialog>
            ) : null}
          </>
        }
      />
      {all.length > 1 || finished.length > 0 ? (
        <TabLinks
          label="Campaigns"
          className="mb-6"
          tabs={[
            ...running.map((c) => ({
              href: `/pledges?show=${c.id}`,
              label: label(c),
              active: c.id === campaign?.id,
            })),
            ...(finished.length > 0
              ? [
                  {
                    href: "/pledges?show=finished",
                    label: "Finished",
                    active: showFinished || Boolean(campaign?.finished_on),
                  },
                ]
              : []),
          ]}
        />
      ) : null}
      {showFinished ? (
        <Panel title="Finished">
          <ul className="flex flex-col divide-y divide-border-subtle">
            {finished.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 py-2">
                <Link
                  href={`/pledges?show=${c.id}`}
                  className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
                >
                  {label(c)}
                </Link>
                <span className="text-sm text-ink-soft">
                  {[
                    ...c.totals.map((t) => `${percent(t.promised, t.left)}% in ${t.currency}`),
                    campaignTime(c),
                  ].join(", ")}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      ) : campaign ? (
        <div className="flex flex-col gap-5">
          <Totals campaign={campaign} />
          {access.givers ? (
            <PledgeTable
              pledges={pledges}
              mayChange={access.treasurer && Boolean(open)}
              campaign={campaign}
            />
          ) : (
            <Alert tone="info">
              You see the totals. Who promised what stays with the treasurer and the member.
            </Alert>
          )}
          <Pagination
            page={page}
            total={found?.count ?? 0}
            hrefFor={(p) => `/pledges?show=${campaign.id}${p > 1 ? `&page=${p}` : ""}`}
          />
          <p className="text-sm text-muted">
            What was given for {campaign.type.toLowerCase()} since {shortDay(campaign.starts_on)}{" "}
            {campaign.starts_on.slice(0, 4)} is taken off each pledge. Nobody types what is left.
          </p>
          <div className="flex flex-wrap gap-2">
            {open ? (
              <>
                {access.givers && campaign.totals.some((t) => t.left > 0) ? (
                  <Link
                    href={`/messages?list=pledge&ref=${campaign.id}`}
                    className={buttonVariants()}
                  >
                    <MessageCircle aria-hidden="true" />
                    Remind by WhatsApp
                  </Link>
                ) : null}
                <CampaignForm types={types} branches={branches} today={today} campaign={campaign} />
                <ConfirmAction
                  action={finishCampaign}
                  fields={{ campaign: campaign.id, finish: "on" }}
                  triggerLabel="Finish"
                  title={`Finish ${campaign.name}?`}
                  description="What is given after today no longer counts for it. You can open it again."
                  confirmLabel="Finish it"
                  variant="primary"
                />
              </>
            ) : (
              <ConfirmAction
                action={finishCampaign}
                fields={{ campaign: campaign.id }}
                triggerLabel="Open again"
                title={`Open ${campaign.name} again?`}
                description="What was given since it was finished counts for it too."
                confirmLabel="Open it"
                variant="primary"
              />
            )}
          </div>
        </div>
      ) : (
        <EmptyState
          icon={<Target />}
          title="Nothing is being promised now"
          description="Start with what it is for, such as a building or a bus. Then write down who promised how much."
        />
      )}
    </>
  );
}

function Totals({ campaign }: { campaign: Campaign }) {
  if (campaign.totals.length === 0) return null;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {campaign.totals.map((t) => (
        <section
          key={t.currency}
          aria-label={CURRENCY_NAME[t.currency as Currency]}
          className="rounded-xl border border-border bg-background p-5"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-ink-soft">{CURRENCY_NAME[t.currency as Currency]}</h2>
            <span className="font-bold tabular-nums">{percent(t.promised, t.left)}%</span>
          </div>
          <p className="mt-2 mb-3 text-ink-soft">
            <span className="font-display text-2xl font-extrabold text-ink tabular-nums md:text-3xl">
              {money(t.paid, t.currency)}
            </span>{" "}
            paid of {money(t.promised, t.currency)} promised
          </p>
          <Meter percent={percent(t.promised, t.left)} />
          <p className="mt-3 text-ink-soft tabular-nums">{money(t.left, t.currency)} left</p>
        </section>
      ))}
    </div>
  );
}

function PledgeTable({
  pledges,
  mayChange,
  campaign,
}: {
  pledges: Pledge[];
  mayChange: boolean;
  campaign: Campaign;
}) {
  if (pledges.length === 0)
    return (
      <EmptyState
        icon={<Target />}
        title="Nobody promised yet"
        description="Add the people who said how much they will give."
      />
    );
  const state = (p: Pledge) =>
    p.left_minor === 0 ? (
      <Badge variant="brand">
        <Check aria-hidden="true" className="size-3.5" />
        Paid in full
      </Badge>
    ) : p.paid <= 0 ? (
      <Badge variant="warning">Not started</Badge>
    ) : null;
  const last = (p: Pledge) =>
    p.last_payment ? shortDay(p.last_payment) : <span className="text-muted">None yet</span>;
  const buttons = (p: Pledge) => (
    <>
      <FormDialog
        trigger={
          <>
            Change<span className="sr-only"> the pledge of {p.name}</span>
          </>
        }
        size="sm"
        title={`Change the pledge of ${p.name}`}
        description={`Now ${money(p.promised, p.currency)} for ${campaign.name}.`}
        action={savePledge}
      >
        <input type="hidden" name="id" value={randomUUID()} />
        <input type="hidden" name="campaign" value={campaign.id} />
        <input type="hidden" name="member" value={p.member_id} />
        <input type="hidden" name="currency" value={p.currency} />
        <FormField
          name="amount"
          label={`What they promise, in ${CURRENCY_NAME[p.currency as Currency]}`}
          required
        >
          <Input inputMode="decimal" autoComplete="off" defaultValue={typed(p.promised)} />
        </FormField>
      </FormDialog>
      <ConfirmAction
        action={cancelPledge}
        fields={{ pledge: p.id }}
        triggerLabel={
          <>
            Cancel<span className="sr-only"> the pledge of {p.name}</span>
          </>
        }
        triggerVariant="ghost"
        title={`Cancel the pledge of ${p.name}?`}
        description="What they gave stays as it is. Only the promise goes away."
        confirmLabel="Cancel the pledge"
        reasonLabel="Why it is cancelled"
      />
    </>
  );
  return (
    <>
      <TableScroll label="Pledges" className="hidden md:block">
        <Table>
          <thead>
            <tr>
              <Th>Name</Th>
              <Th className="text-right">Promised</Th>
              <Th className="text-right">Paid</Th>
              <Th className="text-right">Left</Th>
              <Th>Progress</Th>
              <Th>Last payment</Th>
              {mayChange ? (
                <Th>
                  <span className="sr-only">Change</span>
                </Th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {pledges.map((p) => (
              <tr key={p.id}>
                <Td>
                  <Link
                    href={`/giving/members/${p.member_id}`}
                    className="inline-flex min-h-11 items-center gap-3 font-semibold underline-offset-4 hover:underline"
                  >
                    <Initials name={p.name} />
                    {p.name}
                  </Link>
                </Td>
                <Td className="text-right whitespace-nowrap tabular-nums">
                  {money(p.promised, p.currency)}
                </Td>
                <Td className="text-right whitespace-nowrap tabular-nums">
                  {money(p.paid, p.currency)}
                </Td>
                <Td className="text-right font-semibold whitespace-nowrap tabular-nums">
                  {money(p.left_minor, p.currency)}
                </Td>
                <Td className="min-w-20">
                  {state(p) ?? (
                    <>
                      <span className="sr-only">{percent(p.promised, p.left_minor)}%</span>
                      <Meter percent={percent(p.promised, p.left_minor)} />
                    </>
                  )}
                </Td>
                <Td className="whitespace-nowrap">{last(p)}</Td>
                {mayChange ? (
                  <Td>
                    <div className="flex justify-end gap-1">{buttons(p)}</div>
                  </Td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>
      <CardList label="Pledges">
        {pledges.map((p) => (
          <CardListItem
            key={p.id}
            title={
              <Link
                href={`/giving/members/${p.member_id}`}
                className="inline-flex min-h-11 items-center font-semibold text-primary"
              >
                {p.name}
              </Link>
            }
            badge={state(p) ?? undefined}
          >
            <span className="basis-full font-semibold text-ink tabular-nums">
              {money(p.left_minor, p.currency)} left
            </span>
            <span className="tabular-nums">
              {money(p.paid, p.currency)} of {money(p.promised, p.currency)}
            </span>
            <span>Last payment: {last(p)}</span>
            {mayChange ? <div className="flex basis-full gap-1 pt-1">{buttons(p)}</div> : null}
          </CardListItem>
        ))}
      </CardList>
    </>
  );
}

function PledgeAmount({ currencies }: { currencies: Currency[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField name="amount" label="What they promise" required>
        <Input inputMode="decimal" autoComplete="off" placeholder="0.00" />
      </FormField>
      <FormField name="currency" label="Currency" required>
        <Select defaultValue={currencies.length === 1 ? currencies[0] : ""}>
          {currencies.length === 1 ? null : <option value="">Choose</option>}
          {currencies.map((c) => (
            <option key={c} value={c}>
              {CURRENCY_NAME[c]}
            </option>
          ))}
        </Select>
      </FormField>
    </div>
  );
}

function CampaignForm({
  types,
  branches,
  today,
  campaign,
  accent = false,
}: {
  types: GivingType[];
  branches: Branches;
  today: string;
  /** Changes this one; makes a new one when left out. */
  campaign?: Campaign;
  accent?: boolean;
}) {
  const active = types.filter((t) => t.active);
  return (
    <FormDialog
      trigger={
        campaign ? (
          "Change the name or days"
        ) : (
          <>
            <Target aria-hidden="true" />
            New campaign
          </>
        )
      }
      size={campaign ? "sm" : undefined}
      variant={accent ? "accent" : "secondary"}
      title={campaign ? `Change ${campaign.name}` : "New campaign"}
      description="Members promise an amount. What they give for this type is then taken off."
      action={saveCampaign}
    >
      <input type="hidden" name="id" value={campaign?.id ?? randomUUID()} />
      <FormField name="name" label="Name" hint="For example Building fund 2027" required>
        <Input maxLength={60} autoComplete="off" defaultValue={campaign?.name} />
      </FormField>
      {campaign ? (
        <>
          <input type="hidden" name="change" value="on" />
          <input type="hidden" name="type" value={campaign.type_id} />
          <input type="hidden" name="branch" value={campaign.branch_id} />
        </>
      ) : (
        <>
          <FormField
            name="type"
            label="Type of giving"
            hint="One campaign at a time for each type. New types are added in Settings."
            required
          >
            <Select defaultValue="">
              <option value="">Choose</option>
              {active.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </FormField>
          <BranchField branches={branches} />
        </>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="start" label="Gifts count from" required>
          <Input type="date" defaultValue={campaign?.starts_on ?? today} />
        </FormField>
        <FormField name="end" label="Until">
          <Input type="date" defaultValue={campaign?.ends_on ?? ""} />
        </FormField>
      </div>
    </FormDialog>
  );
}
