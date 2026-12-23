// What giving puts on somebody's dashboard: the total of the month, and what waits for them.
import { rows, selectAll } from "@corex/product/queries";
import type { AttentionItem } from "@corex/ui/components/dashboard";
import { Calculator, FilePenLine, Lock, Smartphone } from "lucide-react";
import { getBranches } from "./branches";
import { longDay } from "./door";
import type { CountState } from "./giving";
import { givingAccess } from "./giving-access";
import { memberHas } from "./session";

/** Open days older than the last few are found on the giving page. */
const OPEN_DAYS = 3;

/** This month's totals, or null for somebody who does not see them. */
export async function givenThisMonth(today: string) {
  const [access, branches] = await Promise.all([givingAccess(), getBranches()]);
  if (!access.totals) return null;
  const list = await selectAll((from, to) =>
    access.supabase
      .rpc("giving_totals", {
        p_branch: (branches.current?.id ?? null) as string,
        p_from: `${today.slice(0, 7)}-01`,
        p_until: today,
      })
      .order("type_id")
      .order("currency")
      .order("method")
      .range(from, to),
  );
  const sum = (currency: string) =>
    list.filter((t) => t.currency === currency).reduce((n, t) => n + t.amount_minor, 0);
  return { USD: sum("USD"), LRD: sum("LRD") };
}

export async function givingNeeds(): Promise<AttentionItem[]> {
  const [access, branches] = await Promise.all([givingAccess(), getBranches()]);
  const { supabase, member } = access;
  const branch = branches.current?.id ?? null;
  const needs: AttentionItem[] = [];

  if (access.treasurer) {
    let query = supabase.rpc("gift_list", { p_status: "waiting" }, { count: "exact", head: true });
    if (branch) query = query.eq("branch_id", branch);
    const { count, error } = await query;
    if (error) throw new Error(error.message);
    if (count)
      needs.push({
        icon: <Smartphone />,
        title: `${count} ${count === 1 ? "payment" : "payments"} to check`,
        detail: "They count once you have seen them in the account",
        href: "/giving/payments?show=waiting",
        action: "Check",
      });
  }
  if (access.approver) {
    let query = supabase
      .rpc("correction_list", {}, { count: "exact", head: true })
      .eq("status", "waiting")
      .eq("mine", false);
    if (branch) query = query.eq("branch_id", branch);
    const { count, error } = await query;
    if (error) throw new Error(error.message);
    if (count)
      needs.push({
        icon: <FilePenLine />,
        title: `${count} ${count === 1 ? "correction" : "corrections"} of giving to approve`,
        detail: "Asked by the treasurer",
        href: "/giving/corrections",
        action: "Review",
      });
  }
  // Counting is the work of these two; pastors may, and are not asked to.
  if (access.treasurer || memberHas(member, ["secretary"])) {
    let query = supabase
      .from("giving_days")
      .select("id, held_on")
      .eq("status", "open")
      .order("held_on", { ascending: false })
      .order("id")
      .limit(OPEN_DAYS);
    if (branch) query = query.eq("branch_id", branch);
    const days = rows(await query);
    const states = await Promise.all(
      days.map(async (d) => ({
        ...d,
        state: rows(await supabase.rpc("count_state", { p_day: d.id })) as unknown as CountState,
      })),
    );
    for (const { id, held_on, state } of states) {
      const href = `/giving/${id}`;
      const day = longDay(held_on);
      if (state.agreed) {
        if (access.treasurer)
          needs.push({
            icon: <Lock />,
            title: `Close ${day}`,
            detail: "Two people counted the same",
            href,
            action: "Open",
          });
      } else if (state.different.length > 0) {
        needs.push({
          icon: <Calculator />,
          title: `The counts of ${day} are not the same`,
          detail: "Count again what is different",
          href,
          action: "Open",
        });
      } else if (state.counts.length > 0 && !state.mine) {
        needs.push({
          icon: <Calculator />,
          title: `Count the offering of ${day}`,
          detail: `${state.counts[0]?.name ?? "Somebody"} counted it once`,
          href,
          action: "Count",
        });
      }
    }
  }
  return needs;
}
