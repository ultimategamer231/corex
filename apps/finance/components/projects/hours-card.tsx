import { rows } from "@corex/product/queries";
import Link from "next/link";
import { takeHoursOff } from "@/app/(app)/projects/actions";
import { ConfirmAction } from "@/components/action-form";
import { SideCard } from "@/components/selling/side";
import { timeText } from "@/lib/hours";
import type { FinanceDb } from "@/lib/supabase";
import { words } from "@/words";

const W = words.projects.bill;

/** The hours an invoice was made of (FIN-57). A draft can give them back. */
export async function HoursCard({ db, id, draft }: { db: FinanceDb; id: string; draft: boolean }) {
  const hours = await db
    .from("hours")
    .select("minutes, project_id, projects(name)")
    .eq("invoice_id", id)
    .limit(1000)
    .then(rows);
  const [first] = hours;
  if (!first) return null;
  return (
    <SideCard title={W.onInvoice}>
      <p className="font-semibold tabular-nums">
        {timeText(hours.reduce((sum, h) => sum + h.minutes, 0))}
      </p>
      <Link
        href={`/projects/${first.project_id ?? ""}`}
        className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px]"
      >
        {first.projects?.name}
      </Link>
      <p className="text-sm text-muted">{W.onInvoiceAbout}</p>
      {draft ? (
        <div className="mt-3">
          <ConfirmAction
            action={takeHoursOff}
            fields={{ id }}
            triggerLabel={W.off}
            triggerVariant="secondary"
            title={W.offAsk}
            description={W.offAbout}
            confirmLabel={W.off}
          />
        </div>
      ) : null}
    </SideCard>
  );
}
