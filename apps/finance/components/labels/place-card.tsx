import { rows } from "@corex/product/queries";
import Link from "next/link";
import { setPlace } from "@/app/(app)/labels/actions";
import { SideCard } from "@/components/selling/side";
import { DialogForm } from "@/components/settings/dialog-form";
import { getShow } from "@/lib/business";
import { momentText } from "@/lib/closing";
import { labelParts, lineLabel, loadLabels, namesOf, wasText } from "@/lib/labels";
import type { FinanceDb } from "@/lib/supabase";
import { words } from "@/words";
import { PlaceFields } from "./place-fields";

const W = words.labels;
type Kind = "invoice" | "bill" | "money";
type Line = { name: string; cost: boolean; project_id: string | null; branch_id: string | null };

async function linesOf(db: FinanceDb, kind: Kind, id: string): Promise<Line[]> {
  if (kind === "money") {
    const parts = await db
      .from("money_entry_parts")
      .select("project_id, branch_id, chart_accounts!inner(name, type)")
      .eq("entry_id", id)
      .in("chart_accounts.type", ["income", "cost"])
      .order("line_no")
      .limit(200)
      .then(rows);
    return parts.map((p) => ({
      ...p,
      name: p.chart_accounts.name,
      cost: p.chart_accounts.type === "cost",
    }));
  }
  const fields = "description, project_id, branch_id" as const;
  const lines = await (
    kind === "invoice"
      ? db.from("sales_lines").select(fields).eq("invoice_id", id)
      : db.from("bill_lines").select(fields).eq("bill_id", id)
  )
    .order("line_no")
    .limit(200)
    .then(rows);
  return lines.map((l) => ({ ...l, name: l.description, cost: kind === "bill" }));
}

/** Which project and branch a document counts for, and who changed it (FIN-53, FIN-102). */
export async function PlaceCard({
  db,
  kind,
  id,
  change,
  reads = true,
}: {
  db: FinanceDb;
  kind: Kind;
  id: string;
  /** The office, for a document that is booked and not cancelled. */
  change: boolean;
  /** May see who changed something. */
  reads?: boolean;
}) {
  const [on, lines] = await Promise.all([labelParts(), linesOf(db, kind, id)]);
  const has = lines.some((l) => l.project_id ?? l.branch_id);
  if (lines.length === 0 || (!has && !on.projects && !on.branches)) return null;
  const mayChange = change && (on.projects || on.branches);
  const [names, labels, changes, show] = await Promise.all([
    namesOf(db, lines),
    mayChange
      ? loadLabels(
          db,
          lines.flatMap((l) => [l.project_id, l.branch_id]),
          { costs: lines.every((l) => l.cost) },
        )
      : null,
    reads
      ? db
          .from("place_changes")
          .select("id, was, made_name, made_at")
          .eq("document_id", id)
          .order("made_at", { ascending: false })
          .limit(5)
          .then(rows)
      : [],
    getShow(),
  ]);
  const one = names.project !== undefined && names.branch !== undefined;
  const before = await namesOf(
    db,
    changes.flatMap((c) =>
      (Array.isArray(c.was)
        ? (c.was as { project: string | null; branch: string | null }[])
        : []
      ).map((w) => ({ project_id: w.project, branch_id: w.branch })),
    ),
  );
  const title =
    on.projects || names.projects.length > 0
      ? on.branches || names.branches.length > 0
        ? W.both
        : W.project
      : W.branch;
  const button =
    title === W.both ? W.change : title === W.project ? W.changeProject : W.changeBranch;
  return (
    <SideCard title={title}>
      {!has ? (
        <p className="text-muted">{on.projects ? W.noProject : W.noBranch}</p>
      ) : one ? (
        <p className="break-words">
          {names.projects[0] && reads ? (
            <Link
              href={`/projects/${names.projects[0].id}`}
              className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline underline-offset-[3px]"
            >
              {names.projects[0].name}
            </Link>
          ) : (
            names.projects[0]?.name
          )}
          {names.branches[0] ? <span className="block">{names.branches[0].name}</span> : null}
        </p>
      ) : (
        <ul className="max-h-72 divide-y divide-border overflow-y-auto">
          {lines.map((l, i) => (
            <li key={`${i}-${l.name}`} className="py-2">
              <span className="block text-sm break-words text-muted">{l.name}</span>
              {lineLabel(names, l) || W.wasNothing}
            </li>
          ))}
        </ul>
      )}
      {changes.length > 0 ? (
        <div className="mt-3 border-t border-border pt-3 text-sm text-muted">
          <p className="font-semibold">{W.was}</p>
          <ul className="mt-1 grid gap-1.5">
            {await Promise.all(
              changes.map(async (c) => (
                <li key={c.id}>
                  {W.wasBy(c.made_name ?? "", await momentText(c.made_at, show))}
                  <span className="block">{W.wasBefore(wasText(before, c.was))}</span>
                </li>
              )),
            )}
          </ul>
        </div>
      ) : null}
      {labels && (labels.projects.length > 0 || labels.branches.length > 0) ? (
        <div className="mt-3">
          <DialogForm action={setPlace} button={button} small title={button} about={W.changeAbout}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="kind" value={kind} />
            <PlaceFields
              labels={labels}
              project={names.project ?? null}
              branch={names.branch ?? null}
            />
          </DialogForm>
        </div>
      ) : null}
    </SideCard>
  );
}
