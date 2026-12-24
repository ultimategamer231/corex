import { CakeSlice, ChevronRight, Gift, HandHeart, Info, Sparkles, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { DemoSkip } from "@/components/demo-guest";
import { JoinPage } from "@/components/join-page";
import { LiveCard } from "@/components/live-card";
import { QrCode } from "@corex/product/components/qr-code";
import { StampCard } from "@/components/stamp-card";
import { appAddress } from "@corex/product/address";
import {
  cardSummary,
  giftLimit,
  giftName,
  headline,
  isUsableToday,
  sortRewards,
  validity,
} from "@/lib/card";
import { getGuest, getGuestMenu, getWelcome } from "@/lib/guest";

export const metadata: Metadata = { title: "My stamp card" };

const ICON = { card: <Gift />, birthday: <CakeSlice />, referral: <HandHeart /> };
const WHY = { card: "Your reward", birthday: "Birthday treat", referral: "Thank you for inviting" };

/** The guest's card: what to show the waiter, the stamps, and the rewards that are ready. */
export default async function MyCardPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const [guest, welcome, address, menu] = await Promise.all([
    getGuest(),
    getWelcome(),
    appAddress(),
    getGuestMenu(),
  ]);
  if (!guest) return <JoinPage />;
  const { new: isNew } = await searchParams;
  const { currency, options } = welcome;
  const { words } = options;
  const rewards = sortRewards(guest.rewards);
  // The reward for today's visit is the one thing to show; the rest are listed under the card.
  const today = rewards.find(
    (r) => r.source === "card" && isUsableToday(r, guest.today) && guest.can_stamp_today,
  );
  const code = today?.code ?? guest.code;
  const qr = (
    <QrCode
      text={`${address}/stamp?code=${code}`}
      label={today ? `Your reward code, ${code}` : `Your code, ${code}`}
      className="size-32"
    />
  );
  const staff = words.staff.toLowerCase();
  return (
    <>
      <LiveCard version={guest.version} />
      <div className="flex flex-col gap-1">
        <h1 className="text-[25px] leading-tight font-extrabold tracking-tight">
          {headline(guest, currency, words)}
        </h1>
        <p className="text-[15px] text-ink-soft">
          {isNew && guest.stamps === 0
            ? `Your card is ready. Show the code to your ${staff} for the first stamp.`
            : today
              ? "Show this code before you pay."
              : `Show your code to the ${staff} each time you pay.`}
        </p>
      </div>
      {today ? (
        <section
          aria-label="Today's reward"
          className="flex items-center justify-between gap-4 rounded-3xl bg-accent p-5 text-accent-foreground"
        >
          <div className="flex min-w-0 flex-col gap-1">
            <p className="font-display text-[clamp(26px,9vw,40px)] leading-none font-extrabold tracking-tight">
              {giftName(today, currency)}
            </p>
            <p className="text-[15px] font-semibold">{giftLimit(today, currency, words)}</p>
            <p className="mt-2 font-display text-2xl font-extrabold tracking-wide">{today.code}</p>
            <p className="text-sm font-medium">{validity(today, guest.today)}</p>
          </div>
          {qr}
        </section>
      ) : (
        <section
          aria-label="Your code"
          className="flex items-center gap-4 rounded-2xl border border-border bg-background p-4"
        >
          {qr}
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="text-sm text-muted">Your code</p>
            <p className="font-display text-[26px] leading-tight font-extrabold tracking-wide text-primary-dark">
              {guest.code}
            </p>
            <p className="text-sm text-muted">
              {guest.can_stamp_today
                ? `One stamp for each ${words.visit}`
                : "Today's stamp is on your card"}
            </p>
          </div>
        </section>
      )}
      <StampCard
        {...cardSummary(guest, currency, words)}
        stamps={guest.stamps}
        size={guest.card_size}
        steps={guest.steps}
        business={options.business}
        cardKey={guest.id}
      />
      <DemoSkip guest={guest} />
      {rewards.filter((r) => r !== today).length > 0 ? (
        <section aria-label="Your rewards">
          <ul className="flex flex-col gap-3">
            {rewards
              .filter((r) => r !== today)
              .map((r) => (
                <li
                  key={r.id}
                  className="flex items-center gap-3.5 rounded-2xl border border-border bg-background p-4"
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-tint text-primary [&_svg]:size-[22px]"
                  >
                    {ICON[r.source]}
                  </span>
                  <div className="flex min-w-0 flex-col">
                    <span className="font-bold">
                      {WHY[r.source]}: {giftName(r, currency)}
                    </span>
                    <span className="text-sm text-muted">
                      {validity(r, guest.today)}, code{" "}
                      <span className="font-semibold text-ink">{r.code}</span>
                    </span>
                  </div>
                </li>
              ))}
          </ul>
        </section>
      ) : null}
      {options.ratings && guest.last_visit === guest.today && !guest.rated_today ? (
        <Link
          href="/me/rate"
          className="flex min-h-14 items-center gap-3.5 rounded-2xl border border-border bg-background p-4 font-bold hover:border-border-strong"
        >
          <Star aria-hidden="true" className="size-[22px] shrink-0 text-warning" />
          <span className="flex-1">How was today? Tell the owner</span>
          <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted" />
        </Link>
      ) : null}
      {options.assistant && menu.length > 0 ? (
        <Link
          href="/me/menu"
          className="flex min-h-14 items-center gap-3.5 rounded-2xl border border-border bg-background p-4 font-bold hover:border-border-strong"
        >
          <Sparkles aria-hidden="true" className="size-[22px] shrink-0 text-primary" />
          <span className="flex-1">Ask about the {words.menu.toLowerCase()}</span>
          <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted" />
        </Link>
      ) : null}
      {today && today.kind !== "item" ? (
        <p className="flex items-start gap-3 text-sm text-ink-soft">
          <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
          The discount is for one {words.bill}. It cannot be exchanged for cash.
        </p>
      ) : null}
      <Link
        href="/me/settings"
        className="inline-flex min-h-11 items-center self-center text-[15px] font-semibold text-primary underline-offset-4 hover:underline"
      >
        Messages and my details
      </Link>
    </>
  );
}
