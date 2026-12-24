import { Section } from "@corex/product/components/section";
import { money, personName } from "@corex/product/format";
import { selectIn } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import Link from "next/link";
import type { OpenCharges } from "@/lib/charges";
import type { ClinicDb } from "@/lib/supabase";
import { dayOfStay, leavingBadge, type Stay } from "@/lib/wards";

/** Patients in the wards: the nights and services so far, and what they paid in before. */
export async function WardBills({
  db,
  stays,
  charges,
  cashier,
  today,
  timezone,
}: {
  db: ClinicDb;
  stays: Stay[];
  charges: OpenCharges[];
  cashier: boolean;
  today: string;
  timezone: string;
}) {
  const paidIn = await selectIn(
    stays.map((s) => s.id),
    (group) =>
      db
        .from("deposit_balances")
        .select("id, admission_id, currency, left_minor")
        .in("admission_id", group)
        .gt("left_minor", 0),
  );
  // Whoever is about to leave comes first.
  const list = [...stays].sort((a, b) => Number(Boolean(b.leaving)) - Number(Boolean(a.leaving)));
  return (
    <Section
      title="In the wards"
      id="wards"
      description="Nights are added every day. An open bill never keeps a patient in bed."
    >
      <ul className="flex max-w-3xl flex-col divide-y divide-border rounded-xl border border-border bg-background px-4">
        {list.map((s) => {
          const name = s.patients ? personName(s.patients) : "Patient";
          const owed = charges.filter((c) => c.patientId === s.patient_id);
          const deposits = new Map<string, number>();
          for (const d of paidIn)
            if (d.admission_id === s.id && d.currency)
              deposits.set(d.currency, (deposits.get(d.currency) ?? 0) + Number(d.left_minor));
          const badge = leavingBadge(s.leaving);
          return (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-semibold">
                  {name}
                  {badge ? (
                    <Badge variant="info" className="ml-2">
                      {badge}
                    </Badge>
                  ) : null}
                </p>
                <p className="text-sm text-muted">
                  {s.bed && s.admitted_at
                    ? `Bed ${s.bed.name}, day ${dayOfStay(s.admitted_at, today, timezone)}`
                    : "Waiting for a bed"}
                </p>
                <p className="text-[15px] text-ink-soft">
                  {owed.length
                    ? `Not billed yet: ${owed.map((c) => money(c.total, c.currency)).join(" and ")}`
                    : "Nothing new to bill"}
                  {deposits.size
                    ? `. Paid in before: ${[...deposits].map(([c, n]) => money(n, c)).join(" and ")}`
                    : ""}
                </p>
              </div>
              {cashier ? (
                <div className="flex flex-wrap gap-2">
                  <Link
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                    href={`/deposits/new?stay=${s.id}`}
                  >
                    Take a deposit
                    <span className="sr-only"> from {name}</span>
                  </Link>
                  {owed.map((c) => (
                    <Link
                      key={c.currency}
                      className={buttonVariants({
                        variant: s.leaving ? "primary" : "secondary",
                        size: "sm",
                      })}
                      href={`/billing/charges?patient=${s.patient_id}&currency=${c.currency}`}
                    >
                      Make the bill{owed.length > 1 ? ` in ${c.currency}` : ""}
                      <span className="sr-only"> for {name}</span>
                    </Link>
                  ))}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
