import type { Currency } from "@corex/core/money";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { date, money } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { TabLinks } from "@corex/ui/components/tab-links";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import {
  cancelEnvelope,
  confirmPayment,
  correctGift,
  decideCorrection,
  rejectPayment,
} from "@/app/(app)/giving/actions";
import { FormField } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import { MemberPicker } from "@/components/member-picker";
import { Tick } from "@/components/tick";
import {
  type Correction,
  CORRECTION_STATUS,
  correctionDetail,
  correctionTitle,
  CURRENCY_NAME,
  type Gift,
  GIFT_STATUS,
  type GivingType,
  methodWord,
  typed,
} from "@/lib/giving";
import type { givingAccess } from "@/lib/giving-access";

type Access = Awaited<ReturnType<typeof givingAccess>>;

const PAGES = [
  ["/giving", "Offerings"],
  ["/giving/payments", "Mobile money and bank"],
  ["/giving/corrections", "Corrections"],
] as const;

/** The pages of giving this person has; the secretary has only the days to count. */
export function GivingTabs({ access, here }: { access: Access; here: string }) {
  if (!access.totals) return null;
  return (
    <TabLinks
      label="Giving"
      className="mb-6"
      tabs={PAGES.filter(([href]) => access.givers || href !== "/giving/payments").map(
        ([href, label]) => ({ href, label, active: href === here }),
      )}
    />
  );
}

/** Tells the treasurer that names were opened to the pastors, by whom and when (CHU-14). */
export function NamesNotice({ access, timezone }: { access: Access; timezone: string }) {
  const { names } = access;
  if (!access.treasurer || !names) return null;
  const by = `${names.changed_by}, ${date(names.changed_at, timezone)}`;
  return (
    <Alert tone="info" className="mt-6">
      {names.opened
        ? `Pastors can see who gave what. Opened by ${by}.`
        : `Pastors can no longer see who gave what. Closed by ${by}.`}
    </Alert>
  );
}

export function TypeAndAmount({
  types,
  currencies,
  old = false,
  label = "For",
  chosen,
}: {
  types: GivingType[];
  currencies: Currency[];
  /** About a closed day: also the types that are no longer used. */
  old?: boolean;
  label?: string;
  /** The type to begin with; the first one when left out. */
  chosen?: string;
}) {
  const active = types.filter((t) => old || t.active);
  return (
    <>
      <FormField name="type" label={label} required>
        <Select defaultValue={chosen ?? active[0]?.id}>
          {active.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="amount" label="Amount" required>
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
    </>
  );
}

/** A member, or a written name for somebody who is not one. */
export function WhoGave({ optional = false }: { optional?: boolean }) {
  return (
    <>
      <MemberPicker name="member" label="Member" />
      <FormField
        name="giver"
        label="Or a name, when it is not a member"
        hint={optional ? "Leave both empty when nobody knows who sent it." : undefined}
      >
        <Input maxLength={120} autoComplete="off" />
      </FormField>
    </>
  );
}

const title = (g: Gift) => g.name ?? "Name not known";

export function GiftRow({
  gift,
  children,
  twice = false,
  day,
  own = false,
}: {
  gift: Gift;
  /** Its buttons. */
  children?: React.ReactNode;
  twice?: boolean;
  /** Shown when the list has more than one day. */
  day?: string;
  /** On the page of the person who gave it: what it was for comes first, not the name. */
  own?: boolean;
}) {
  const gone = gift.status === "cancelled" || gift.status === "rejected";
  const changed = gift.now_minor !== gift.amount_minor;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
      {own ? null : <Initials name={title(gift)} />}
      <div className="min-w-0 flex-1 basis-40">
        {own ? (
          <p className="font-semibold break-words">{gift.type}</p>
        ) : gift.member_id ? (
          <Link
            href={`/giving/members/${gift.member_id}`}
            className="-my-2.5 inline-flex min-h-11 items-center py-2.5 font-semibold text-primary underline-offset-4 hover:underline"
          >
            {title(gift)}
          </Link>
        ) : (
          <p className="font-semibold break-words">{title(gift)}</p>
        )}
        <p className="text-sm break-words text-ink-soft first-letter:uppercase">
          {[
            own ? null : gift.type,
            methodWord(gift.method),
            gift.reference ? `number ${gift.reference}` : null,
            gift.from_member ? "written by the member" : null,
            day,
          ]
            .filter(Boolean)
            .join(", ")}
        </p>
        {gone ? (
          <p className="text-sm break-words text-muted">
            {gift.status === "cancelled" ? "Cancelled" : "Rejected"}: {gift.reason}
          </p>
        ) : null}
        {twice ? <Badge variant="warning">Written down twice?</Badge> : null}
      </div>
      <div className="ml-auto text-right">
        <p className={gone ? "text-muted line-through" : "font-semibold tabular-nums"}>
          {money(gift.now_minor, gift.currency)}
        </p>
        {changed ? (
          <p className="text-sm text-muted tabular-nums">
            First written: {money(gift.amount_minor, gift.currency)}
          </p>
        ) : null}
      </div>
      {children ? <div className="flex flex-wrap justify-end gap-2">{children}</div> : null}
    </li>
  );
}

const amountOf = (g: Gift) => money(g.now_minor, g.currency);

/** For an envelope of an open day. */
export function CancelEnvelope({ gift }: { gift: Gift }) {
  return (
    <ConfirmAction
      action={cancelEnvelope}
      fields={{ gift: gift.id }}
      triggerLabel={
        <>
          Cancel<span className="sr-only"> the envelope of {title(gift)}</span>
        </>
      }
      title={`Cancel the envelope of ${title(gift)}?`}
      description={`${amountOf(gift)} no longer counts as theirs. The envelope stays in the list with your reason.`}
      confirmLabel="Cancel the envelope"
      reasonLabel="What went wrong"
    />
  );
}

/** For a gift that counts already: only a correction changes it (CHU-09). */
export function CorrectGift({ gift }: { gift: Gift }) {
  return (
    <FormDialog
      trigger={
        <>
          Correct<span className="sr-only"> the gift of {title(gift)}</span>
        </>
      }
      size="sm"
      title={`Correct the gift of ${title(gift)}`}
      description={`Now ${amountOf(gift)}, ${gift.type.toLowerCase()}. A pastor approves the change, and it is dated that day.`}
      action={correctGift}
      submit="Ask for the correction"
    >
      <input type="hidden" name="id" value={randomUUID()} />
      <input type="hidden" name="gift" value={gift.id} />
      <FormField
        name="amount"
        label={`What it should be, in ${CURRENCY_NAME[gift.currency as Currency]}`}
        hint="0 when it was not theirs at all."
        required
      >
        <Input inputMode="decimal" autoComplete="off" defaultValue={typed(gift.now_minor)} />
      </FormField>
      {gift.day_id ? <Tick name="total" label="The money counted that day was wrong too" /> : null}
      <FormField name="reason" label="What went wrong" required>
        <Input maxLength={200} />
      </FormField>
    </FormDialog>
  );
}

/** The treasurer looks in the church's own account first (CHU-11). */
export function CheckPayment({ gift }: { gift: Gift }) {
  return (
    <>
      <FormDialog
        trigger={
          <>
            Check<span className="sr-only"> the payment of {title(gift)}</span>
          </>
        }
        size="sm"
        title={`Is ${amountOf(gift)} there?`}
        description={`From ${title(gift)}, ${methodWord(gift.method)}. Look in the church's own account, not at a message somebody shows you.`}
        action={confirmPayment}
        submit="Yes, the money is there"
      >
        <input type="hidden" name="gift" value={gift.id} />
        <FormField
          name="reference"
          label="Number of the payment"
          hint="From the church's account. Each number counts once."
          required
        >
          <Input autoComplete="off" maxLength={60} defaultValue={gift.reference ?? ""} />
        </FormField>
      </FormDialog>
      <ConfirmAction
        action={rejectPayment}
        fields={{ gift: gift.id }}
        triggerLabel={
          <>
            Not there<span className="sr-only">: the payment of {title(gift)}</span>
          </>
        }
        title="The money is not there?"
        description={`${amountOf(gift)} from ${title(gift)} will not count. The entry stays with your reason.`}
        confirmLabel="Reject it"
        reasonLabel="What you found"
      />
    </>
  );
}

export function CorrectionList({
  corrections,
  access,
  timezone,
}: {
  corrections: Correction[];
  access: Access;
  timezone: string;
}) {
  return (
    <ul className="flex flex-col divide-y divide-border-subtle">
      {corrections.map((c) => {
        const status = CORRECTION_STATUS[c.status as keyof typeof CORRECTION_STATUS];
        const name = correctionTitle(c);
        const mayApprove = c.status === "waiting" && !c.mine && access.approver;
        const mayStop = c.status === "waiting" && (c.mine || access.approver);
        return (
          <li key={c.id} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{name}</p>
              <Badge variant={status.tone}>{status.label}</Badge>
            </div>
            <p className="text-sm break-words text-ink-soft">{correctionDetail(c)}</p>
            <p className="text-[15px] break-words">{c.reason}</p>
            <p className="text-sm text-muted">
              Asked by {c.asked_by}, {date(c.asked_at, timezone)}
              {c.decided_by && c.status !== "withdrawn"
                ? `; ${c.status} by ${c.decided_by}, ${date(c.decided_at, timezone)}`
                : ""}
            </p>
            {mayStop ? (
              <div className="mt-1 flex flex-wrap gap-2">
                {mayApprove ? (
                  <ConfirmAction
                    action={decideCorrection}
                    fields={{ correction: c.id, approve: "true" }}
                    triggerLabel={
                      <>
                        Approve<span className="sr-only"> {name}</span>
                      </>
                    }
                    triggerVariant="primary"
                    variant="primary"
                    title="Approve this correction?"
                    description={`${name}. It is dated today and cannot be taken back.`}
                    confirmLabel="Approve"
                  />
                ) : null}
                <ConfirmAction
                  action={decideCorrection}
                  fields={{ correction: c.id, approve: "" }}
                  triggerLabel={
                    <>
                      {c.mine ? "Take back" : "Refuse"}
                      <span className="sr-only"> {name}</span>
                    </>
                  }
                  title={c.mine ? "Take this back?" : "Refuse this correction?"}
                  description="Nothing changes. The request stays in the list."
                  confirmLabel={c.mine ? "Take it back" : "Refuse"}
                />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function GiftBadge({ status }: { status: string }) {
  const { label, tone } = GIFT_STATUS[status as keyof typeof GIFT_STATUS];
  return <Badge variant={tone}>{label}</Badge>;
}
