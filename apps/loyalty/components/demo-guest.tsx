import { buttonVariants } from "@corex/ui/components/button";
import { FastForward, Smartphone } from "lucide-react";
import Link from "next/link";
import { makeDemoGuest, nextVisit } from "@/app/demo-actions";
import { isUsableToday, type Snapshot } from "@/lib/card";
import { demoInstance } from "@/lib/demo";
import { getGuest } from "@/lib/guest";
import { DemoButton } from "./demo-button";

/** The code this guest shows now: today's reward, or the guest's own. */
export function codeNow(guest: Snapshot): string {
  const reward = guest.rewards.find(
    (r) => r.source === "card" && isUsableToday(r, guest.today) && guest.can_stamp_today,
  );
  return reward?.code ?? guest.code;
}

/** Demo only, on the waiter's pages: the visitor's own guest, so there is a code to try. */
export async function DemoGuest({ page }: { page: "/stamp" | "/redeem" }) {
  if (!demoInstance()) return null;
  const guest = await getGuest();
  return (
    <section
      aria-label="Your guest in this demo"
      className="flex w-full max-w-lg flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-dashed border-border-strong p-4"
    >
      <Smartphone aria-hidden="true" className="size-6 shrink-0 text-primary" />
      <div className="min-w-0 flex-1 basis-48">
        <p className="font-bold">{guest ? guest.name : "No guest here yet"}</p>
        <p className="text-sm text-muted">
          {!guest
            ? "Make one, and you have a code to try."
            : guest.can_stamp_today
              ? `Your guest in this demo, code ${codeNow(guest)}`
              : "Your guest in this demo already has today's stamp."}
        </p>
      </div>
      {!guest ? (
        <DemoButton action={makeDemoGuest} variant="secondary">
          Make a guest
        </DemoButton>
      ) : guest.can_stamp_today ? (
        <Link
          href={`${page}?code=${codeNow(guest)}`}
          className={buttonVariants({ variant: "secondary" })}
        >
          Use this code
        </Link>
      ) : (
        <DemoButton
          action={nextVisit}
          variant="secondary"
          icon={<FastForward aria-hidden="true" />}
        >
          Next visit
        </DemoButton>
      )}
    </section>
  );
}

/** Demo only, on the guest's card: a real card takes weeks, so the visitor can skip ahead. */
export function DemoSkip({ guest }: { guest: Snapshot }) {
  if (!demoInstance()) return null;
  const fresh = guest.visits === 0;
  if (!fresh && guest.can_stamp_today) return null;
  return (
    <section
      aria-label="In this demo"
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-dashed border-border-strong p-4"
    >
      <p className="min-w-0 flex-1 basis-40 text-[15px] text-ink-soft">
        {fresh
          ? "A new card is empty. Fill in three visits to see the reward sooner."
          : "The next stamp is for another day. Go there now."}
      </p>
      <DemoButton action={nextVisit} variant="secondary" icon={<FastForward aria-hidden="true" />}>
        {fresh ? "Add three visits" : "Next visit"}
      </DemoButton>
    </section>
  );
}
