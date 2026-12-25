import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { CircleCheck, DoorClosed, UserRoundCog, Wallet, Wrench } from "lucide-react";
import type { Metadata } from "next";
import { FormField } from "@/components/action-form";
import { ExpenseFields } from "@/components/expense-fields";
import { FormDialog } from "@/components/form-dialog";
import { Pills } from "@/components/pills";
import { ProblemFields } from "@/components/problem-form";
import { addDays, shortDay } from "@/lib/days";
import { getFeatures } from "@/lib/feature-state";
import { DESK, HOUSE, OFFICE } from "@/lib/roles";
import { byNumber } from "@/lib/rooms";
import { memberHas, requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";
import { askExpense } from "../expenses/actions";
import { closeRoom, finishRepair, reportProblem, setFixer } from "../house-actions";

export const metadata: Metadata = { title: "Repairs" };

export default async function RepairsPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  const { supabase, member } = await requireRoles([...HOUSE, ...DESK]);
  const done = (await searchParams).show === "done";
  const desk = memberHas(member, DESK);
  const [{ on }, today, rooms, open, finished] = await Promise.all([
    getFeatures(),
    getToday(),
    // The housekeeper reads no table of rooms, only the list (HOT-10).
    supabase.rpc("house_rooms").then(rows),
    selectAll((from, to) =>
      supabase
        .from("repairs")
        .select("*")
        .is("done_at", null)
        .order("reported_at")
        .order("id")
        .range(from, to),
    ),
    done
      ? supabase
          .from("repairs")
          .select("*")
          .not("done_at", "is", null)
          .order("done_at", { ascending: false })
          .limit(50)
          .then(rows)
      : [],
  ]);
  const list = done ? finished : open;
  /** The optional part: who does it and what it costs. */
  const costs = desk && on.has("repairs");
  const paid =
    costs && list.length > 0 && memberHas(member, OFFICE)
      ? await supabase.rpc("repair_costs", { p_ids: list.map((p) => p.id) }).then(rows)
      : [];
  const costOf = (id: string) =>
    paid
      .filter((c) => c.repair_id === id)
      .map((c) => money(c.amount_minor, c.currency))
      .join(" and ");
  const roomName = (id: string | null) => rooms.find((r) => r.id === id)?.number;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Repairs"
        description={
          open.length === 0 ? "Nothing is waiting" : `${open.length} waiting to be repaired`
        }
        actions={
          <FormDialog
            variant="accent"
            trigger={
              <>
                <Wrench aria-hidden="true" />
                Report a problem
              </>
            }
            title="Report a problem"
            description="The front desk sees it at once."
            action={reportProblem}
            submit="Report"
          >
            <ProblemFields rooms={[...rooms].sort(byNumber)} />
          </FormDialog>
        }
      />
      <div className="mb-5">
        <Pills
          label="Show"
          items={[
            { href: "/repairs", label: "Waiting", count: open.length, active: !done },
            { href: "/repairs?show=done", label: "Repaired", active: done },
          ]}
        />
      </div>
      {list.length === 0 ? (
        <EmptyState
          icon={<CircleCheck />}
          title={done ? "Nothing repaired yet" : "No problems"}
          description="Housekeepers report problems from their phone, and they appear here at once."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((p) => {
            const number = roomName(p.room_id);
            const where = p.place ?? `Room ${number ?? ""}`;
            return (
              <li
                key={p.id}
                className="flex flex-col gap-3 rounded-xl border border-border-strong/40 bg-background p-4 md:flex-row md:items-center"
              >
                <div className="min-w-0 flex-1">
                  <h2 className="flex flex-wrap items-center gap-2 text-base font-bold">
                    {where}
                    {p.until_date && !p.done_at ? (
                      <Badge variant="warning">Closed until {shortDay(p.until_date)}</Badge>
                    ) : null}
                  </h2>
                  <p className="text-[15px] wrap-anywhere">{p.what}</p>
                  <p className="text-sm text-muted">
                    Reported {shortDay(p.reported_at.slice(0, 10))}
                    {p.done_at ? `, repaired ${shortDay(p.done_at.slice(0, 10))}` : ""}
                    {p.done_note ? `: ${p.done_note}` : ""}
                  </p>
                  {costs && (p.fixer || costOf(p.id)) ? (
                    <p className="mt-1 text-[15px]">
                      {p.fixer ? <span className="font-semibold">{p.fixer}</span> : null}
                      {p.fixer && costOf(p.id) ? ". " : ""}
                      {costOf(p.id) ? `Paid until now: ${costOf(p.id)}` : ""}
                    </p>
                  ) : null}
                </div>
                {p.done_at && !costs ? null : (
                  <div className="flex flex-wrap gap-2 md:max-w-sm md:justify-end">
                    {costs ? (
                      <>
                        {p.done_at ? null : (
                          <FormDialog
                            size="sm"
                            trigger={
                              <>
                                <UserRoundCog aria-hidden="true" />
                                Who fixes it<span className="sr-only"> {where}</span>
                              </>
                            }
                            title="Who fixes it?"
                            description={`${where}: ${p.what}`}
                            action={setFixer}
                          >
                            <input type="hidden" name="id" value={p.id} />
                            <FormField name="fixer" label="Name and phone number">
                              <Input
                                maxLength={120}
                                autoComplete="off"
                                defaultValue={p.fixer ?? ""}
                              />
                            </FormField>
                          </FormDialog>
                        )}
                        <FormDialog
                          size="sm"
                          trigger={
                            <>
                              <Wallet aria-hidden="true" />
                              Ask for money<span className="sr-only"> for {where}</span>
                            </>
                          }
                          title="What does it cost?"
                          description="It goes to Expenses. Somebody else says yes or no before the money leaves the box."
                          action={askExpense}
                          submit="Ask"
                        >
                          <ExpenseFields
                            kind="repairs"
                            what={`${where}: ${p.what}`.slice(0, 200)}
                            repair={p.id}
                          />
                        </FormDialog>
                      </>
                    ) : null}
                    {!p.done_at && p.room_id && memberHas(member, OFFICE) ? (
                      <FormDialog
                        size="sm"
                        trigger={
                          <>
                            <DoorClosed aria-hidden="true" />
                            {p.until_date ? "Change the days" : "Close the room"}
                            <span className="sr-only"> {number}</span>
                          </>
                        }
                        title={`Close room ${number} for repair`}
                        description="Nobody can book it on these nights. A guest who has it must be moved first."
                        action={closeRoom}
                      >
                        <input type="hidden" name="id" value={p.id} />
                        <FormField name="until" label="Can be used again on" required>
                          <Input
                            type="date"
                            min={addDays(today, 1)}
                            defaultValue={p.until_date ?? addDays(today, 1)}
                          />
                        </FormField>
                      </FormDialog>
                    ) : null}
                    {desk && !p.done_at ? (
                      <ConfirmAction
                        action={finishRepair}
                        fields={{ id: p.id }}
                        triggerLabel={
                          <>
                            Repaired<span className="sr-only"> {where}</span>
                          </>
                        }
                        title={`${where} is repaired?`}
                        description={
                          p.until_date
                            ? "The coming nights are free again, and the housekeeper cleans the room first."
                            : "It leaves the list of open problems."
                        }
                        reasonLabel="What was done?"
                        reasonRequired={false}
                        confirmLabel="It is repaired"
                        variant="primary"
                      />
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
