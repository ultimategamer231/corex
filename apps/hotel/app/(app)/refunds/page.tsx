import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { Undo2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { RequestBadge } from "@/components/bill-parts";
import { Lines } from "@/components/bits";
import { clockTime } from "@/lib/board";
import { shortDay } from "@/lib/days";
import { methodName, requestKind } from "@/lib/money";
import { getSettings } from "@/lib/org";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { staffNames } from "@/lib/staff";
import { decideRequest } from "../bills/actions";

export const metadata: Metadata = { title: "Refunds and discounts" };

export default async function RefundsPage() {
  const { supabase, member } = await requireRoles(OFFICE);
  const list = (waiting: boolean) => {
    const query = supabase.from("requests").select("*");
    return waiting
      ? query.eq("state", "waiting").order("asked_at").limit(200)
      : query.neq("state", "waiting").order("decided_at", { ascending: false }).limit(50);
  };
  const [waiting, decided, { timezone }, nameOf] = await Promise.all([
    list(true).then(rows),
    list(false).then(rows),
    getSettings(),
    staffNames(supabase),
  ]);
  const ids = [...new Set([...waiting, ...decided].map((r) => r.bill_id))];
  const bills = new Map(
    ids.length === 0
      ? []
      : (
          await supabase
            .from("bill_list")
            .select("id, guest_name, room_numbers, currency, number")
            .in("id", ids)
            .then(rows)
        ).map((b) => [b.id, b]),
  );
  type Request = (typeof waiting)[number];
  const who = (r: Request) => {
    const b = bills.get(r.bill_id);
    return (
      <>
        <p className="font-semibold">
          {requestKind(r.kind)}, {money(r.amount_minor, b?.currency ?? "USD")}
          {r.method ? ` in ${methodName(r.method).toLowerCase()}` : ""}
        </p>
        <Link
          href={`/bills/${r.bill_id}`}
          className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
        >
          {b?.guest_name ?? "Guest"}, {b?.number}
        </Link>
        <p className="-mt-1 text-[15px] wrap-anywhere">{r.reason}</p>
        <p className="text-sm text-muted">
          {nameOf(r.asked_by)}, {shortDay(r.asked_at.slice(0, 10))} at{" "}
          {clockTime(r.asked_at, timezone)}
        </p>
      </>
    );
  };
  return (
    <>
      <PageHeader title="Refunds and discounts" description="One person asks, another decides" />
      <div className="flex flex-col gap-6">
        {waiting.length === 0 ? (
          <EmptyState
            icon={<Undo2 />}
            title="Nothing waits"
            description="When somebody asks for a refund, a large discount or to take something off a bill, it appears here."
          />
        ) : (
          <Panel id="waiting" title="Waiting">
            <Lines>
              {waiting.map((r) => (
                <li
                  key={r.id}
                  className="flex flex-col justify-between gap-3 py-4 md:flex-row md:items-center"
                >
                  <div className="min-w-0">{who(r)}</div>
                  {r.asked_by === member.userId ? (
                    <p className="text-[15px] text-ink-soft md:max-w-52 md:text-right">
                      You asked for this, so somebody else decides.
                    </p>
                  ) : (
                    <div className="flex shrink-0 flex-wrap items-start gap-2">
                      <ActionForm action={decideRequest} className="gap-2">
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="approve" value="true" />
                        <SubmitButton size="sm">
                          Approve
                          <span className="sr-only"> for {bills.get(r.bill_id)?.guest_name}</span>
                        </SubmitButton>
                      </ActionForm>
                      <ConfirmAction
                        action={decideRequest}
                        fields={{ id: r.id }}
                        triggerLabel={
                          <>
                            Refuse
                            <span className="sr-only"> for {bills.get(r.bill_id)?.guest_name}</span>
                          </>
                        }
                        title="Refuse this?"
                        description="The person who asked reads your answer on the bill."
                        reasonLabel="Why not?"
                        confirmLabel="Refuse"
                      />
                    </div>
                  )}
                </li>
              ))}
            </Lines>
          </Panel>
        )}
        {decided.length > 0 ? (
          <Panel id="decided" title="Decided" caption="The last 50">
            <Lines>
              {decided.map((r) => (
                <li key={r.id} className="flex items-start justify-between gap-3 py-4">
                  <div className="min-w-0">
                    {who(r)}
                    <p className="mt-1 text-sm text-ink-soft">
                      {r.state === "approved" ? "Approved" : "Refused"} by {nameOf(r.decided_by)}
                      {r.decided_note ? `: ${r.decided_note}` : ""}
                    </p>
                  </div>
                  <RequestBadge state={r.state} />
                </li>
              ))}
            </Lines>
          </Panel>
        ) : null}
      </div>
    </>
  );
}
