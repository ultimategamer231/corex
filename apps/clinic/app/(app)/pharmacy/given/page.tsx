import { longDay, personName, todayIso } from "@corex/product/format";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { Pill } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PharmacyTabs } from "@/components/pharmacy-tabs";
import { dayBounds, shiftDay, timeOf } from "@/lib/clinic";
import { getFeatures, requireFeature } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { countText, pharmacyList } from "@/lib/pharmacy";
import { PHARMACIST } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { undoMedicine } from "../actions";

export const metadata: Metadata = { title: "Medicines given" };

type Props = { searchParams: Promise<{ day?: string }> };

/** What went over the counter on a day, and the way back from a mistake. */
export default async function GivenPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(PHARMACIST);
  await requireFeature("pharmacy");
  const [{ timezone }, { on }, params] = await Promise.all([
    getSettings(),
    getFeatures(),
    searchParams,
  ]);
  const today = todayIso(timezone);
  const oldest = shiftDay(today, -30);
  const asked = params.day ?? "";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(asked) && asked >= oldest && asked < today ? asked : today;
  const { start, end } = dayBounds(day, timezone);
  const list = (await pharmacyList(supabase, "done", start)).filter(
    (l) => l.given_at !== null && Date.parse(l.given_at) < Date.parse(end),
  );
  return (
    <>
      <PageHeader title="Medicines given" description={longDay(day)} />
      <PharmacyTabs active="given" pharmacist wards={on.has("wards")} />
      <nav aria-label="Day" className="mb-5 flex flex-wrap gap-2">
        {day > oldest ? (
          <Link
            className={buttonVariants({ variant: "secondary", size: "sm" })}
            href={`/pharmacy/given?day=${shiftDay(day, -1)}`}
          >
            The day before
          </Link>
        ) : null}
        {day < today ? (
          <Link
            className={buttonVariants({ variant: "secondary", size: "sm" })}
            href={`/pharmacy/given?day=${shiftDay(day, 1)}`}
          >
            The day after
          </Link>
        ) : null}
      </nav>
      {list.length === 0 ? (
        <EmptyState
          icon={<Pill />}
          title="Nothing was given"
          description="Medicines you give to a patient appear here."
        />
      ) : (
        <TableScroll label="Medicines given">
          <Table>
            <thead>
              <tr>
                <Th>Time</Th>
                <Th>Patient</Th>
                <Th>Medicine</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {list.map((l) => (
                <tr key={l.item_id}>
                  <Td className="tabular-nums">{timeOf(l.given_at ?? "", timezone)}</Td>
                  <Td>
                    <p className="font-semibold">{personName(l)}</p>
                    <p className="text-sm whitespace-nowrap text-muted">{l.patient_number}</p>
                  </Td>
                  <Td>
                    <p className="font-semibold">{l.stock_name ?? l.medicine}</p>
                    {l.state === "elsewhere" ? (
                      <Badge variant="neutral">Buys it elsewhere</Badge>
                    ) : (
                      <p className="text-sm text-ink-soft">
                        {countText(l.quantity ?? 0, l.form ?? "piece")}
                      </p>
                    )}
                  </Td>
                  <Td>
                    <ConfirmAction
                      action={undoMedicine}
                      fields={{ id: l.dispensing_id ?? "" }}
                      triggerLabel={
                        <>
                          Undo<span className="sr-only">: {l.stock_name ?? l.medicine}</span>
                        </>
                      }
                      title={l.state === "elsewhere" ? "Give it here after all?" : "Not given?"}
                      description={
                        l.state === "elsewhere"
                          ? "It goes back on your list."
                          : "Only when the medicine is back in your hands. It returns to the stock, and waits for the patient again."
                      }
                      confirmLabel="Undo"
                      reasonLabel="Reason"
                    />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </>
  );
}
