import { CorexMark } from "@corex/ui/brand";
import { cn } from "@corex/ui/lib/utils";
import { SkipLink } from "@corex/ui/shell";
import { FastForward, UserPlus, UserRoundCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { makeDemoGuest, newGuest, nextVisit } from "@/app/demo-actions";
import { DemoButton } from "@/components/demo-button";
import { codeNow } from "@/components/demo-guest";
import { QrCode } from "@corex/product/components/qr-code";
import { TryOnPhone } from "@/components/try-on-phone";
import { appAddress } from "@corex/product/address";
import { firstName, type Snapshot } from "@/lib/card";
import { demoInstance } from "@/lib/demo";
import { getGuest } from "@/lib/guest";
import { OWNER } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";

export const metadata: Metadata = { title: "Presenter mode" };

/** The table whose QR code the guest scans (packages/db/src/demo/loyalty.ts). */
const TABLE = "/t/table04";

type Step = {
  name: string;
  say: string;
  /** What each side shows; the code is what the guest's phone shows now. */
  guest: string;
  staff: (guest: Snapshot | null) => string;
};

const at = (path: string) => (guest: Snapshot | null) =>
  guest?.can_stamp_today ? `${path}?code=${codeNow(guest)}` : path;

const STEPS = {
  join: {
    name: "Join",
    say: "The guest scans the code on the table, types a name and has a card. No app, no password.",
    guest: TABLE,
    staff: () => "/",
  },
  ask: {
    name: "Ask",
    say: 'Type a question on the phone, such as "I have $10 and I don\'t eat meat". Switch a dish to sold out, then ask again.',
    guest: "/me/menu",
    staff: () => "/menu",
  },
  stamp: {
    name: "Stamp",
    say: "Enter a bill, for example 18, and press Add the stamp. Watch the card on the phone.",
    guest: "/me",
    staff: at("/stamp"),
  },
  reward: {
    name: "Reward",
    say: "Press Go to the next visit. The phone shows 50% off, and the staff side opens the code. Enter a bill, for example 24.",
    guest: "/me",
    staff: at("/redeem"),
  },
  rate: {
    name: "Rate",
    say: "Press the stars and write a few words on the phone. Press Rate above again, and the owner has it.",
    guest: "/me/rate",
    staff: () => "/ratings",
  },
} satisfies Record<string, Step>;

type StepName = keyof typeof STEPS;

/** For a meeting: the guest's phone and the owner's screen side by side, both the real app. */
export default async function PresenterPage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string; again?: string }>;
}) {
  // DEMO_MODE is read per request, never fixed at build time.
  await connection();
  if (!demoInstance()) notFound();
  const { member } = await getSession();
  if (!memberHas(member, OWNER)) redirect("/login");
  const { step: asked, again } = await searchParams;
  const names = Object.keys(STEPS) as StepName[];
  const current = names.find((n) => n === asked) ?? "join";
  const step: Step = STEPS[current];
  const [guest, address] = await Promise.all([getGuest(), appAddress()]);
  const joinUrl = `${address}${TABLE}`;
  // Pressing a step again opens both sides afresh.
  const round = again === "1" ? "" : "&again=1";
  const frame = `${current}-${again ?? ""}-${guest?.id ?? "new"}`;
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <SkipLink />
      <header className="dark-surface bg-primary-dark text-white">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 md:px-8">
          <p className="flex items-center gap-3 font-display font-bold">
            <CorexMark className="size-8" />
            <span>
              Corex Loyalty, <span className="text-on-dark">presenter mode</span>
            </span>
          </p>
          <nav aria-label="Steps" className="order-last w-full xl:order-none xl:w-auto">
            <ol className="flex flex-wrap gap-2">
              {names.map((name, i) => {
                const active = name === current;
                return (
                  <li key={name}>
                    <Link
                      href={`/presenter?step=${name}${active ? round : ""}`}
                      prefetch={false}
                      aria-current={active ? "step" : undefined}
                      className={cn(
                        "inline-flex min-h-11 items-center gap-2 rounded-full py-1.5 pr-4 pl-2.5 text-[15px] font-bold transition-colors duration-150",
                        active
                          ? "bg-accent text-accent-foreground"
                          : "bg-white/12 text-white hover:bg-white/20",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "inline-flex size-6 items-center justify-center rounded-full text-[13px]",
                          active ? "bg-accent-foreground text-white" : "bg-white text-primary-dark",
                        )}
                      >
                        {i + 1}
                      </span>
                      {STEPS[name].name}
                    </Link>
                  </li>
                );
              })}
            </ol>
          </nav>
          <div className="flex flex-wrap items-center gap-2">
            <TryOnPhone>
              <QrCode
                text={joinUrl}
                label="QR code to join on your own phone"
                className="size-64 max-w-full self-center"
              />
            </TryOnPhone>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center rounded-lg px-3 font-semibold text-white hover:underline"
            >
              Exit
            </Link>
          </div>
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-5 px-4 py-5 outline-none md:px-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
          <div className="min-w-0 flex-1 basis-80">
            <h1 className="text-xl font-bold">
              Step {names.indexOf(current) + 1}: {step.name}
            </h1>
            <p className="max-w-[70ch] text-[15px] text-ink-soft">{step.say}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {guest ? (
              <>
                <DemoButton
                  action={newGuest}
                  variant="secondary"
                  icon={<UserPlus aria-hidden="true" />}
                >
                  New guest
                </DemoButton>
                <DemoButton
                  action={nextVisit}
                  variant="primary"
                  icon={<FastForward aria-hidden="true" />}
                >
                  {guest.visits === 0 ? "Add three visits" : "Go to the next visit"}
                </DemoButton>
              </>
            ) : (
              <DemoButton
                action={makeDemoGuest}
                variant="secondary"
                icon={<UserRoundCheck aria-hidden="true" />}
              >
                Use a ready guest
              </DemoButton>
            )}
          </div>
        </div>
        <div className="grid flex-1 items-start gap-6 lg:grid-cols-[392px_minmax(0,1fr)] xl:gap-8">
          <section aria-labelledby="guest-side" className="flex flex-col gap-2.5">
            <h2 id="guest-side" className="font-display font-bold text-ink-soft">
              {guest ? `What ${firstName(guest.name)} sees` : "What the guest sees"}
            </h2>
            <div className="mx-auto w-full max-w-[392px] overflow-hidden rounded-[44px] border-[11px] border-ink bg-background">
              <iframe
                key={`guest-${frame}`}
                src={guest || current === "join" ? step.guest : TABLE}
                title="The guest's phone"
                className="block h-[clamp(500px,calc(100dvh-14.5rem),760px)] w-full"
              />
            </div>
          </section>
          <section aria-labelledby="staff-side" className="flex min-w-0 flex-col gap-2.5">
            <h2 id="staff-side" className="font-display font-bold text-ink-soft">
              What the staff see
            </h2>
            <div className="overflow-hidden rounded-2xl border border-border-strong bg-background">
              <iframe
                key={`staff-${frame}`}
                src={step.staff(guest)}
                title="The staff screen"
                className="block h-[calc(clamp(500px,calc(100dvh-14.5rem),760px)+20px)] w-full"
              />
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
