import { ConfirmAction } from "@corex/product/components/confirm-action";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { PageHeader } from "@corex/ui/components/page-header";
import { Stamp } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PendingStamps } from "@/components/pending";
import { amount, ordinal } from "@/lib/card";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { MANAGER, STAFF } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { cancelVisit } from "../counter-actions";

export const metadata: Metadata = { title: "Today" };

/** Today's stamps: a waiter's own, everyone's for the owner and managers. */
export default async function TodayPage() {
  const { supabase, member } = await requireRoles(STAFF);
  const manager = memberHas(member, MANAGER);
  const settings = await getSettings();
  const { words } = readOptions(settings.config);
  const [visits, members] = await Promise.all([
    supabase.rpc("visits_today").then(rows),
    supabase.from("memberships").select("user_id, display_name").then(rows),
  ]);
  const staff = new Map(members.map((m) => [m.user_id, m.display_name]));
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: settings.timezone,
    hour: "2-digit",
    minute: "2-digit",
  });
  const posted = visits.filter((v) => v.status === "posted");
  // Only a guest's latest stamp can be cancelled (LOY-07).
  const latest = new Map<string, string>();
  for (const v of posted) if (!latest.has(v.guest_id)) latest.set(v.guest_id, v.id);
  return (
    <>
      <PageHeader
        title="Today"
        description={
          posted.length === 0
            ? "Stamps added today are listed here."
            : `${posted.length} ${posted.length === 1 ? "stamp" : "stamps"}${manager ? "" : " added by you"}`
        }
      />
      <div className="flex max-w-3xl flex-col gap-5">
        <PendingStamps />
        {visits.length === 0 ? (
          <EmptyState
            icon={<Stamp />}
            title="No stamps yet today"
            description={`Add one when a guest pays the ${words.bill}.`}
            action={
              <Link href="/stamp" className={buttonVariants({ variant: "primary" })}>
                Add a stamp
              </Link>
            }
          />
        ) : (
          <ul className="flex flex-col divide-y divide-border-subtle rounded-xl border border-border bg-background">
            {visits.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                <Initials name={v.guest_name} />
                <div className="flex min-w-0 flex-1 basis-52 flex-col">
                  <p className="font-semibold">
                    {v.guest_name}, {ordinal(v.visit_no)} stamp{" "}
                    {v.status === "void" ? <Badge variant="danger">Cancelled</Badge> : null}
                    {v.late ? <Badge variant="warning">Added late</Badge> : null}
                  </p>
                  <p className="text-sm text-muted">
                    {time.format(new Date(v.created_at))}
                    {manager ? `, ${staff.get(v.staff_id) ?? "former staff"}` : ""}, {words.bill}{" "}
                    {amount(v.bill_minor, settings.baseCurrency)}
                    {v.discount_minor > 0
                      ? `, ${amount(v.discount_minor, settings.baseCurrency)} off`
                      : ""}
                  </p>
                </div>
                {v.status === "posted" && latest.get(v.guest_id) === v.id ? (
                  <ConfirmAction
                    action={cancelVisit}
                    fields={{ id: v.id }}
                    triggerLabel="Cancel"
                    title="Cancel this stamp?"
                    description={`The stamp of ${v.guest_name} is taken off the card, and a reward used with it can be used again.`}
                    confirmLabel="Cancel the stamp"
                    reasonLabel="Reason"
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
