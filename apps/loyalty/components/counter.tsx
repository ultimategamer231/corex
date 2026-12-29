"use client";

import { type Currency, MoneyError, parseMajor } from "@corex/core/money";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { cn } from "@corex/ui/lib/utils";
import { useOnlineStatus } from "@corex/ui/shell";
import { CircleCheck, Gift as GiftIcon, ShieldCheck, Stamp } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState, useTransition } from "react";
import { giveItem, lookUp, saveVisit } from "@/app/(app)/counter-actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { LinkPhone } from "@/components/link-phone";
import { ScanButton } from "@/components/scanner";
import type { Words } from "@/lib/business";
import {
  amount,
  cardSummary,
  discountOn,
  firstName,
  giftLimit,
  giftName,
  isUsableToday,
  ordinal,
  type Reward,
  sortRewards,
  validity,
} from "@/lib/card";
import type { Found } from "@/lib/counter";

type Mode = "stamp" | "reward";

type Props = {
  mode: Mode;
  currency: Currency;
  words: Words;
  timezone: string;
  /** From a QR code opened with the phone's own camera. */
  initial?: { text: string; found: Found | null; message: string | null };
};

/** Today where the business is, on this device's clock. */
function todayAt(timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
}

function billMinor(text: string): bigint | null {
  try {
    return parseMajor(text, "USD").amountMinor;
  } catch (error) {
    if (error instanceof MoneyError) return null;
    throw error;
  }
}

/** Finding a guest by code, number or camera, then adding the stamp or giving the reward. */
export function Counter({ mode, currency, words, timezone, initial }: Props) {
  const online = useOnlineStatus();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(initial?.text ?? "");
  const [found, setFound] = useState<Found | null>(initial?.found ?? null);
  const [message, setMessage] = useState<string | null>(initial?.message ?? null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function search(typed: string) {
    setText(typed);
    setMessage(null);
    setDone(null);
    // Without a connection the typed code is saved as it is (OfflineStamp).
    if (!navigator.onLine) return;
    startTransition(async () => {
      try {
        const result = await lookUp(typed);
        if ("found" in result) setFound(result.found);
        else {
          setFound(null);
          setMessage(result.message);
        }
      } catch {
        setMessage("The guest could not be looked up. Check the connection and try again.");
      }
    });
  }

  function finish(text: string) {
    setDone(text);
    setFound(null);
    setText("");
    router.refresh();
  }

  return (
    <div className="flex w-full max-w-lg flex-col gap-5">
      {done ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-2xl bg-tint p-4 text-primary-dark"
        >
          <CircleCheck aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
          <p className="text-[17px] leading-snug font-semibold">{done}</p>
        </div>
      ) : null}
      <form
        method="post"
        className="flex flex-col gap-1.5"
        aria-label="Find the guest"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          search(text);
        }}
      >
        <Label htmlFor="guest-code">
          {mode === "reward"
            ? "Reward code, guest's code or phone number"
            : "Guest's code or phone number"}
        </Label>
        <div className="flex gap-2.5">
          <Input
            ref={input}
            id="guest-code"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setFound(null);
              setMessage(null);
            }}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={40}
            placeholder="MK-7K24"
            className="min-h-13 font-display text-xl font-bold tracking-wide placeholder:font-normal"
          />
          <ScanButton onCode={search} />
          {online ? (
            <Button type="submit" className="min-h-13" disabled={pending || !text.trim()}>
              {pending ? "Finding..." : "Find"}
            </Button>
          ) : null}
        </div>
      </form>
      {message ? <Alert tone="danger">{message}</Alert> : null}
      {found ? (
        <FoundGuest
          key={found.guest.id + (found.rewardId ?? "")}
          mode={mode}
          found={found}
          currency={currency}
          words={words}
          onDone={finish}
        />
      ) : online ? null : mode === "stamp" ? (
        <OfflineStamp code={text} words={words} currency={currency} timezone={timezone} />
      ) : (
        <Alert tone="warning">
          Giving a reward needs internet, to be sure it was not used before.
        </Alert>
      )}
    </div>
  );
}

function FoundGuest({
  mode,
  found,
  currency,
  words,
  onDone,
}: {
  mode: Mode;
  found: Found;
  currency: Currency;
  words: Words;
  onDone: (message: string) => void;
}) {
  const { guest } = found;
  const name = firstName(guest.name);
  const usable = sortRewards(guest.rewards).filter((r) => isUsableToday(r, guest.today));
  const scanned = usable.find((r) => r.id === found.rewardId);
  const items = usable.filter((r) => r.kind === "item");
  const discounts = usable.filter((r) => r.kind !== "item");
  const suggested = scanned ?? discounts.find((r) => r.source === "card");
  return (
    <>
      <section
        aria-label="Guest"
        className="flex flex-col gap-3 rounded-2xl border border-border bg-background p-4"
      >
        <div className="flex items-center gap-3">
          <Initials name={guest.name} className="size-11 text-[15px]" />
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="truncate font-bold">{guest.name}</p>
            <p className="text-sm text-muted">
              {guest.stamps} of {guest.card_size} stamps,{" "}
              {seenBefore(guest.last_visit, guest.today, words)}
            </p>
          </div>
          <Badge variant="brand">Found</Badge>
        </div>
        <div aria-hidden="true" className="h-2 rounded-full bg-surface-muted">
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${(guest.stamps / guest.card_size) * 100}%` }}
          />
        </div>
        <LinkPhone guestId={guest.id} name={name} />
      </section>
      {found.rewardOver ? (
        <Alert tone="danger">This reward was already used, or its last day has passed.</Alert>
      ) : null}
      {mode === "reward" && usable.length === 0 && !found.rewardOver ? (
        <Alert tone="info">
          {name} has no reward for today. {cardSummary(guest, currency, words).title},{" "}
          {cardSummary(guest, currency, words).detail.toLowerCase()}.
        </Alert>
      ) : null}
      {items.map((r) => (
        <ItemReward key={r.id} reward={r} name={name} today={guest.today} onDone={onDone} />
      ))}
      {guest.can_stamp_today ? (
        mode === "stamp" || discounts.length > 0 ? (
          <VisitForm
            mode={mode}
            found={found}
            discounts={discounts}
            suggested={suggested?.kind === "item" ? undefined : suggested}
            currency={currency}
            words={words}
            onDone={onDone}
          />
        ) : (
          <Link
            href={`/stamp?code=${guest.code}`}
            className={buttonVariants({ variant: "secondary", className: "self-start" })}
          >
            Add today&apos;s stamp instead
          </Link>
        )
      ) : (
        <Alert tone="warning">
          {name} already has today&apos;s stamp. One stamp per guest per day protects you.
        </Alert>
      )}
    </>
  );
}

function seenBefore(last: string | null, today: string, words: Words): string {
  if (!last) return `first ${words.visit}`;
  if (last === today) return "here today";
  const days = Math.round((Date.parse(today) - Date.parse(last)) / 86_400_000);
  return `last ${words.visit} ${days === 1 ? "yesterday" : `${days} days ago`}`;
}

/** The bill, the reward used on it, and what the guest pays. */
function VisitForm({
  mode,
  found,
  discounts,
  suggested,
  currency,
  words,
  onDone,
}: {
  mode: Mode;
  found: Found;
  discounts: Reward[];
  suggested?: Reward;
  currency: Currency;
  words: Words;
  onDone: (message: string) => void;
}) {
  const { guest } = found;
  const name = firstName(guest.name);
  // One id per form: pressing twice, or a lost answer, never adds two stamps.
  const [id] = useState(() => crypto.randomUUID());
  const [bill, setBill] = useState("");
  const [chosen, setChosen] = useState<string>(
    suggested?.id ?? (mode === "reward" ? (discounts[0]?.id ?? "") : ""),
  );
  const reward = discounts.find((r) => r.id === chosen);
  const minor = billMinor(bill);
  const off = reward && minor !== null ? discountOn(reward, minor) : 0n;
  const no = guest.stamps + 1;
  return (
    <ActionForm
      action={saveVisit}
      resetOnSuccess={false}
      onSuccess={(state) => onDone(state.message ?? "Saved.")}
      aria-label={mode === "reward" ? "Give the reward" : "Add the stamp"}
    >
      <input type="hidden" name="id" value={id} suppressHydrationWarning />
      <input type="hidden" name="guest_id" value={guest.id} />
      {discounts.length > 0 ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-semibold">Reward on this {words.bill}</legend>
          {discounts.map((r) => (
            <RewardChoice
              key={r.id}
              value={r.id}
              checked={chosen === r.id}
              onChoose={setChosen}
              title={giftName(r, currency)}
              detail={[
                r.visit_no ? `${ordinal(r.visit_no)} ${words.visit}` : null,
                giftLimit(r, currency, words)?.replace("your", "the").replace(/^Up/, "up"),
                validity(r, guest.today).toLowerCase(),
              ]
                .filter(Boolean)
                .join(", ")}
            />
          ))}
          {mode === "stamp" ? (
            <RewardChoice
              value=""
              checked={chosen === ""}
              onChoose={setChosen}
              title="No reward now"
              detail={`${name} keeps it for another ${words.visit}`}
            />
          ) : null}
        </fieldset>
      ) : (
        <input type="hidden" name="reward_id" value="" />
      )}
      <FormField
        name="bill"
        label={`${capital(words.bill)} amount (${currency})`}
        hint={
          guest.min_bill_minor > 0
            ? `The smallest ${words.bill} for a stamp is ${amount(guest.min_bill_minor, currency)}.`
            : undefined
        }
        required
      >
        <Input
          inputMode="decimal"
          autoComplete="off"
          placeholder="18.00"
          value={bill}
          onChange={(event) => setBill(event.target.value)}
          className="min-h-13 text-lg"
        />
      </FormField>
      {reward && minor !== null ? (
        <dl className="flex flex-col gap-2.5 rounded-2xl border border-border bg-background p-4 tabular-nums">
          <Line label={capital(words.bill)} value={amount(Number(minor), currency)} />
          <Line
            label={giftName(reward, currency)}
            value={`-${amount(Number(off), currency)}`}
            className="font-semibold text-primary-dark"
          />
          <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
            <dt className="font-display text-[17px] font-bold">{name} pays</dt>
            <dd className="font-display text-3xl leading-none font-extrabold tracking-tight">
              {amount(Number(minor - off), currency)}
            </dd>
          </div>
        </dl>
      ) : null}
      <p className="flex items-start gap-2.5 text-sm text-ink-soft">
        <ShieldCheck aria-hidden="true" className="mt-px size-5 shrink-0 text-primary" />
        {reward
          ? "The code works once. Take the payment as usual; Corex does not collect money."
          : `This makes stamp ${no} of ${guest.card_size}. It keeps your name and the time.`}
      </p>
      <SubmitButton variant="accent" size="lg" className="w-full">
        {reward ? <GiftIcon aria-hidden="true" /> : <Stamp aria-hidden="true" />}
        {reward ? "Use the reward and add the stamp" : "Add the stamp"}
      </SubmitButton>
    </ActionForm>
  );
}

function RewardChoice({
  value,
  checked,
  onChoose,
  title,
  detail,
}: {
  value: string;
  checked: boolean;
  onChoose: (value: string) => void;
  title: string;
  detail: string;
}) {
  const id = `reward-${value || "none"}`;
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border bg-background px-4 py-2.5",
        checked ? "border-primary bg-tint" : "border-border hover:border-border-strong",
      )}
    >
      <input
        id={id}
        type="radio"
        name="reward_id"
        value={value}
        checked={checked}
        onChange={() => onChoose(value)}
        className="size-5 shrink-0 accent-primary"
      />
      <span className="min-w-0 font-bold">
        {title}
        <span className="block text-sm font-normal text-ink-soft">{detail}</span>
      </span>
    </label>
  );
}

function Line({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={cn("flex justify-between gap-3", className)}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function ItemReward({
  reward,
  name,
  today,
  onDone,
}: {
  reward: Reward;
  name: string;
  today: string;
  onDone: (message: string) => void;
}) {
  const why = {
    card: "Card reward",
    birthday: "Birthday treat",
    referral: "For inviting a friend",
  };
  return (
    <ActionForm
      action={giveItem}
      onSuccess={() => onDone(`${reward.item ?? "The gift"} given to ${name}.`)}
      aria-label={`${why[reward.source]}: ${reward.item}`}
      className="rounded-2xl border border-border bg-background p-4"
    >
      <input type="hidden" name="reward_id" value={reward.id} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <p className="font-bold">
            {why[reward.source]}: {reward.item}
          </p>
          <p className="text-sm text-muted">
            {validity(reward, today)}, code {reward.code}
          </p>
        </div>
        <SubmitButton pendingLabel="Giving...">Give it</SubmitButton>
      </div>
    </ActionForm>
  );
}

/** Without internet: the code and the bill are kept on this device and added later. */
function OfflineStamp({
  code,
  words,
  currency,
  timezone,
}: {
  code: string;
  words: Words;
  currency: Currency;
  timezone: string;
}) {
  const [id] = useState(() => crypto.randomUUID());
  const date = useRef<HTMLInputElement>(null);
  return (
    // The day is read when the stamp is saved: the page may have been open since yesterday.
    <div
      onSubmitCapture={() => {
        if (date.current) date.current.value = todayAt(timezone);
      }}
    >
      <ActionForm
        action={saveVisit}
        offline="visits"
        resetOnSuccess={false}
        aria-label="Add the stamp without internet"
      >
        <Alert tone="warning">
          You are offline. The stamp is kept on this device and added when you are back online.
          Rewards need internet.
        </Alert>
        <input type="hidden" name="id" defaultValue={id} />
        <input type="hidden" name="code" value={code} />
        <input type="hidden" name="date" ref={date} defaultValue="" />
        <FormField name="bill" label={`${capital(words.bill)} amount (${currency})`} required>
          <Input
            inputMode="decimal"
            autoComplete="off"
            placeholder="18.00"
            className="min-h-13 text-lg"
          />
        </FormField>
        <SubmitButton variant="accent" size="lg" className="w-full" disabled={!code.trim()}>
          <Stamp aria-hidden="true" />
          Save the stamp
        </SubmitButton>
      </ActionForm>
    </div>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
