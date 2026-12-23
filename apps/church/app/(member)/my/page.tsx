import { formatPhone } from "@corex/core/phone";
import { appAddress } from "@corex/product/address";
import { money, todayIso } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { ChevronRight, Target } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { DropCard, KeepCard } from "@/components/keep-card";
import { Meter } from "@/components/meter";
import { MyCard } from "@/components/my-card";
import { MyEventCard } from "@/components/my-events";
import { cardLink } from "@/lib/cards";
import { demoInstance } from "@/lib/demo";
import { getChurch, getMe } from "@/lib/my";
import { greeting } from "@/lib/my-page";
import { openSamplePage } from "../actions";

export const metadata: Metadata = { title: "My card" };

export default async function MyPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const [church, me, address, params] = await Promise.all([
    getChurch(),
    getMe(),
    appAddress(),
    searchParams,
  ]);
  if (!me)
    return (
      <div className="flex flex-col gap-3 pt-6">
        <DropCard />
        <h1 className="font-display text-[26px] leading-tight font-extrabold">
          Your page is not open on this phone
        </h1>
        <p className="text-[17px] text-ink-soft">
          Every member of {church.orgName} can have a page with their card, their giving, events and
          the Bible. Ask the church office to send you the link. It opens on one phone and works for
          a day.
        </p>
        {demoInstance() ? (
          <ActionForm action={openSamplePage}>
            <SubmitButton size="lg">Open the sample member&apos;s page</SubmitButton>
          </ActionForm>
        ) : church.phone ? (
          <a
            href={`tel:${church.phone}`}
            className="inline-flex min-h-11 items-center self-start font-semibold text-primary underline underline-offset-4"
          >
            Call the office: {formatPhone(church.phone)}
          </a>
        ) : null}
      </div>
    );
  const link = cardLink(address, me.code);
  const next = me.events.find((e) => !e.cancelled);
  const today = todayIso(church.timezone);
  return (
    <>
      <KeepCard mark={[today, me.number, me.code, me.last_name].join("|")} />
      <h1 className="font-display text-[26px] leading-tight font-extrabold break-words">
        {greeting(new Date(), church.timezone)}, {me.first_name}
      </h1>
      {params.new ? (
        <Alert tone="success">
          This is your page. To find it again, open the menu of your browser and choose Add to Home
          screen.
        </Alert>
      ) : null}
      <MyCard link={link} number={me.number} />
      {(me.pledges ?? [])
        .filter((p) => !p.finished)
        .map((p) => (
          <Link
            key={`${p.campaign}${p.currency}`}
            href="/my/giving"
            className="flex items-center gap-3 rounded-xl border border-border bg-background p-4 hover:border-border-strong"
          >
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-tint text-primary-dark">
              <Target aria-hidden="true" className="size-[22px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-semibold break-words">
                {p.campaign} pledge
              </span>
              <span className="mb-1.5 block text-[15px] text-ink-soft tabular-nums">
                {money(p.paid, p.currency)} paid, {money(p.left_minor, p.currency)} left
              </span>
              <Meter percent={(p.paid / p.promised) * 100} />
            </span>
            <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-primary" />
          </Link>
        ))}
      {next ? <MyEventCard event={next} /> : null}
      {me.services.held > 0 ? (
        <p className="flex items-baseline justify-between gap-3 px-1 text-[15px] text-ink-soft">
          Services attended this year
          <strong className="text-ink tabular-nums">
            {me.services.came} of {me.services.held}
          </strong>
        </p>
      ) : null}
    </>
  );
}
