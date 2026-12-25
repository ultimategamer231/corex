import { CorexMark } from "@corex/ui/brand";
import { buttonVariants } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { redirect } from "next/navigation";
import { CalendarClock, Eye, MessageCircle } from "lucide-react";
import { COREX_EMAIL, writeToCorex } from "../corex";
import { todayIso } from "../format";
import { getAccess, noticeFor } from "../subscription";

/**
 * The line above the top bar when the subscription is about to end or has ended. Nothing is
 * drawn while all is well, and never in a demo.
 */
export async function SubscriptionNotice({
  isAdmin,
  orgName,
}: {
  /** The client's own Admin, who gets the invoices. */
  isAdmin: boolean;
  orgName: string;
}) {
  const notice = noticeFor(await getAccess(), { isAdmin, orgName, today: todayIso() });
  if (!notice) return null;
  const Icon = notice.tone === "view" ? Eye : CalendarClock;
  return (
    <aside
      aria-label="Subscription"
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 border-b px-3 py-1.5 text-sm font-medium md:px-6",
        notice.tone === "view"
          ? "border-danger/30 bg-danger-subtle text-danger"
          : "border-warning/30 bg-warning-subtle text-warning",
      )}
    >
      <p className="flex min-w-0 items-center gap-2 py-1">
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span>{notice.text}</span>
      </p>
      <a
        href={notice.contact}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg font-semibold underline-offset-4 hover:underline"
      >
        <MessageCircle className="size-4" aria-hidden="true" />
        Write to Corex
      </a>
    </aside>
  );
}

/** The only page of a closed system (app/closed/page.tsx). */
export async function ClosedPage() {
  if ((await getAccess()).mode !== "closed") redirect("/");
  return (
    <main
      id="main"
      tabIndex={-1}
      className="flex min-h-dvh items-center justify-center bg-surface px-4 py-12 outline-none"
    >
      <div className="flex w-full max-w-md flex-col items-start gap-4 rounded-2xl border border-border bg-background p-6 shadow-pop md:p-8">
        <CorexMark className="size-10" />
        <h1 className="text-2xl font-bold">This system is closed for now</h1>
        <p>
          All records are safe and nothing was deleted. The system opens again within minutes after
          the subscription is paid, with everything as it was.
        </p>
        <p>Do you manage this system? Write to Corex and we help you the same day.</p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <a
            href={writeToCorex("paid", "a client")}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: "primary", size: "lg" })}
          >
            <MessageCircle aria-hidden="true" />
            Write on WhatsApp
          </a>
          <a
            href={`mailto:${COREX_EMAIL}`}
            className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline"
          >
            {COREX_EMAIL}
          </a>
        </div>
      </div>
    </main>
  );
}
