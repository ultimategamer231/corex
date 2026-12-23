import { formatPhone } from "@corex/core/phone";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Section } from "@corex/product/components/section";
import { date } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { Stamp } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { BirthdayOptions } from "@/components/join-form";
import { LinkPhone } from "@/components/link-phone";
import { StampCard } from "@/components/stamp-card";
import { Stars } from "@/components/stars";
import {
  amount,
  cardSummary,
  firstName,
  giftName,
  ordinal,
  type Snapshot,
  sortRewards,
  validity,
} from "@/lib/card";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { staffNames } from "@/lib/staff";
import { cancelVisit } from "../../counter-actions";
import { eraseGuest, updateGuest } from "../actions";

export const metadata: Metadata = { title: "Guest" };

const SOURCE = { card: "", birthday: "Birthday treat: ", referral: "For a friend: " };
const LAST = 50;

export default async function GuestPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(MANAGER);
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { data: person, error } = await supabase
    .from("guests")
    .select("id, name, phone, birthday_month, consent, created_at, erased_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!person || person.erased_at) notFound();
  const [settings, guest, visits, ratings, staff] = await Promise.all([
    getSettings(),
    supabase
      .rpc("staff_guest", { p_guest: id })
      .then(rows)
      .then((g) => g as unknown as Snapshot),
    supabase
      .from("visits")
      .select("id, date, visit_no, bill_minor, discount_minor, status, void_reason, staff_id")
      .eq("guest_id", id)
      .order("created_at", { ascending: false })
      .limit(LAST)
      .then(rows),
    supabase
      .from("ratings")
      .select("id, date, stars, comment")
      .eq("guest_id", id)
      .order("date", { ascending: false })
      .limit(10)
      .then(rows),
    staffNames(supabase),
  ]);
  const currency = settings.baseCurrency;
  const { words, business } = readOptions(settings.config);
  const rewards = sortRewards(guest.rewards);
  const latest = visits.find((v) => v.status === "posted")?.id;
  const name = firstName(person.name);
  return (
    <>
      <PageHeader
        title={person.name}
        description={`${guest.code}, joined ${date(person.created_at, settings.timezone)}, ${guest.visits} ${guest.visits === 1 ? words.visit : words.visits}`}
        actions={
          <Link
            href={`/stamp?code=${guest.code}`}
            className={buttonVariants({ variant: "primary" })}
          >
            <Stamp aria-hidden="true" />
            Add a stamp
          </Link>
        }
      />
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <StampCard
            {...cardSummary(guest, currency, words)}
            stamps={guest.stamps}
            size={guest.card_size}
            steps={guest.steps}
            business={business}
          />
          {rewards.length > 0 ? (
            <ul aria-label="Rewards ready" className="flex flex-col gap-2">
              {rewards.map((r) => (
                <li key={r.id} className="rounded-xl border border-border bg-background p-4">
                  <p className="font-semibold">
                    {SOURCE[r.source]}
                    {giftName(r, currency)}
                  </p>
                  <p className="text-sm text-muted">
                    {validity(r, guest.today)}, code {r.code}
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
          <LinkPhone guestId={guest.id} name={name} />
        </div>
        <div className="flex min-w-0 flex-col gap-8">
          <Section
            title={words.visits.charAt(0).toUpperCase() + words.visits.slice(1)}
            id="visits"
            description={visits.length === LAST ? `The last ${LAST}.` : undefined}
          >
            {visits.length === 0 ? (
              <p className="text-muted">None yet.</p>
            ) : (
              <TableScroll label="Visits">
                <Table>
                  <thead>
                    <tr>
                      <Th>Date</Th>
                      <Th>Stamp</Th>
                      <Th className="text-right">Paid</Th>
                      <Th className="text-right">Discount</Th>
                      <Th>By</Th>
                      <Th>
                        <span className="sr-only">Actions</span>
                      </Th>
                    </tr>
                  </thead>
                  <tbody>
                    {visits.map((v) => (
                      <tr key={v.id}>
                        <Td className="whitespace-nowrap">{date(v.date)}</Td>
                        <Td>{ordinal(v.visit_no)}</Td>
                        <Td className="text-right whitespace-nowrap">
                          {amount(v.bill_minor - v.discount_minor, currency)}
                        </Td>
                        <Td className="text-right whitespace-nowrap">
                          {v.discount_minor > 0 ? amount(v.discount_minor, currency) : ""}
                        </Td>
                        <Td className="whitespace-nowrap">{staff(v.staff_id)}</Td>
                        <Td className="text-right">
                          {v.status === "void" ? (
                            <Badge variant="danger">Cancelled: {v.void_reason}</Badge>
                          ) : v.id === latest ? (
                            <ConfirmAction
                              action={cancelVisit}
                              fields={{ id: v.id }}
                              triggerLabel="Cancel"
                              title="Cancel this stamp?"
                              description="The stamp is taken off the card, and a reward used with it can be used again."
                              confirmLabel="Cancel the stamp"
                              reasonLabel="Reason"
                            />
                          ) : null}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableScroll>
            )}
          </Section>
          {ratings.length > 0 ? (
            <Section title="Ratings" id="ratings">
              <ul className="flex flex-col divide-y divide-border-subtle rounded-xl border border-border bg-background px-4">
                {ratings.map((r) => (
                  <li key={r.id} className="flex flex-col gap-1 py-3">
                    <p className="flex items-center gap-3">
                      <Stars value={r.stars} />
                      <span className="text-sm text-muted">{date(r.date)}</span>
                    </p>
                    {r.comment ? <p>{r.comment}</p> : null}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
          <Section title="Details" id="details">
            <ActionForm
              action={updateGuest}
              resetOnSuccess={false}
              aria-label="Guest details"
              className="rounded-xl border border-border bg-background p-5"
            >
              <input type="hidden" name="id" value={person.id} />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField name="name" label="Name" required>
                  <Input defaultValue={person.name} maxLength={80} />
                </FormField>
                <FormField name="phone" label="Phone number" required>
                  <Input type="tel" defaultValue={person.phone ? formatPhone(person.phone) : ""} />
                </FormField>
                <FormField name="birthday_month" label="Birthday month">
                  <Select defaultValue={person.birthday_month ?? ""}>
                    <BirthdayOptions />
                  </Select>
                </FormField>
              </div>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] text-ink-soft">
                <input
                  type="checkbox"
                  name="consent"
                  defaultChecked={person.consent}
                  className="size-[22px] shrink-0 accent-primary"
                />
                The guest agreed to messages about their rewards
              </label>
              <SubmitButton className="self-start">Save</SubmitButton>
            </ActionForm>
            <div>
              <ConfirmAction
                action={eraseGuest}
                fields={{ id: person.id }}
                triggerLabel="Delete this guest"
                title={`Delete ${person.name}?`}
                description="The name, phone number, rewards and messages are removed for good. The stamps stay in your totals without a name. This cannot be undone."
                confirmLabel="Delete for good"
              />
            </div>
          </Section>
        </div>
      </div>
    </>
  );
}
