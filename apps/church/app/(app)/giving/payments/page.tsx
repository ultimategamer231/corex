import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Card } from "@corex/ui/components/card";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, pageFrom, Pagination } from "@corex/ui/components/pagination";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { Plus, Smartphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { FormField } from "@/components/action-form";
import { BranchField } from "@/components/branch-field";
import { FormDialog } from "@/components/form-dialog";
import {
  CheckPayment,
  CorrectGift,
  GiftBadge,
  GiftRow,
  GivingTabs,
  NamesNotice,
  TypeAndAmount,
  WhoGave,
} from "@/components/giving-parts";
import { Tick } from "@/components/tick";
import { getBranches } from "@/lib/branches";
import { shortDay } from "@/lib/door";
import { type Gift, inOrder, METHOD } from "@/lib/giving";
import { givingAccess } from "@/lib/giving-access";
import { givingTypes } from "@/lib/giving-data";
import { getSettings } from "@/lib/org";
import { addPayment } from "../actions";

export const metadata: Metadata = { title: "Mobile money and bank" };

const SHOW = {
  all: "All",
  waiting: "To check",
  confirmed: "Checked",
  rejected: "Rejected",
} as const;
type Show = keyof typeof SHOW;

const linkTo = (show: Show, page = 1) => {
  const query = new URLSearchParams();
  if (show !== "all") query.set("show", show);
  if (page > 1) query.set("page", String(page));
  return query.size > 0 ? `/giving/payments?${query}` : "/giving/payments";
};

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; page?: string }>;
}) {
  const access = await givingAccess();
  if (!access.givers) redirect("/giving");
  const { supabase } = access;
  const [settings, branches, params, types] = await Promise.all([
    getSettings(),
    getBranches(),
    searchParams,
    givingTypes(supabase),
  ]);
  const show: Show =
    params.show && Object.hasOwn(SHOW, params.show) ? (params.show as Show) : "all";
  const page = pageFrom(params.page);
  const today = todayIso(settings.timezone);
  let query = supabase
    .rpc("gift_list", show === "all" ? {} : { p_status: show }, { count: "exact" })
    .is("day_id", null);
  if (branches.current) query = query.eq("branch_id", branches.current.id);
  const list = await query
    .order("given_on", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const payments = list.error?.code === "PGRST103" ? [] : (rows(list) as Gift[]);
  return (
    <>
      <PageHeader
        title="Mobile money and bank"
        description="Each payment counts once, after the treasurer has seen it in the church's account."
        actions={
          access.treasurer ? (
            <FormDialog
              trigger={
                <>
                  <Plus aria-hidden="true" />
                  Add a payment
                </>
              }
              variant="accent"
              title="Add a payment"
              description="Money sent to the church's mobile money or bank account."
              action={addPayment}
            >
              <input type="hidden" name="id" value={randomUUID()} />
              <WhoGave optional />
              <TypeAndAmount types={types} currencies={inOrder(settings.enabledCurrencies)} />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField name="method" label="Paid with" required>
                  <Select defaultValue="">
                    <option value="">Choose</option>
                    {Object.entries(METHOD).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField name="date" label="Day" required>
                  <Input type="date" defaultValue={today} max={today} />
                </FormField>
              </div>
              <FormField
                name="reference"
                label="Number of the payment"
                hint="Needed before it counts. Each number counts once."
              >
                <Input autoComplete="off" maxLength={60} />
              </FormField>
              <BranchField branches={branches} />
              <Tick name="checked" label="I have seen it in the church's account" />
            </FormDialog>
          ) : undefined
        }
      />
      <GivingTabs access={access} here="/giving/payments" />
      <nav aria-label="Show" className="mb-5">
        <ul className="flex flex-wrap gap-2">
          {(Object.keys(SHOW) as Show[]).map((key) => (
            <li key={key}>
              <Link
                href={linkTo(key)}
                aria-current={key === show ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full border px-4 text-[15px] font-semibold",
                  key === show
                    ? "border-primary bg-tint text-primary-dark"
                    : "border-border bg-background text-ink-soft hover:border-border-strong",
                )}
              >
                {SHOW[key]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {payments.length === 0 ? (
        <EmptyState
          icon={<Smartphone />}
          title={show === "all" ? "No payment yet" : "None here"}
          description="Payments by Orange Money, MTN Mobile Money and bank appear here."
        />
      ) : (
        <>
          <Card className="px-5 py-2">
            <ul className="flex flex-col divide-y divide-border-subtle">
              {payments.map((g) => (
                <GiftRow key={g.id} gift={g} day={shortDay(g.given_on)}>
                  <span className="self-center">
                    <GiftBadge status={g.status} />
                  </span>
                  {access.treasurer && g.status === "waiting" ? <CheckPayment gift={g} /> : null}
                  {access.treasurer && g.status === "confirmed" && g.now_minor > 0 ? (
                    <CorrectGift gift={g} />
                  ) : null}
                </GiftRow>
              ))}
            </ul>
          </Card>
          <Pagination
            page={page}
            total={list.count ?? 0}
            hrefFor={(p) => linkTo(show, p)}
            className="mt-5"
          />
        </>
      )}
      <NamesNotice access={access} timezone={settings.timezone} />
    </>
  );
}
