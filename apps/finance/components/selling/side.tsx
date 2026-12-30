// The cards beside a document.
import type * as React from "react";
import { CARD } from "@/components/card";
import { ActionForm, ConfirmAction, SubmitButton } from "@/components/action-form";
import { closeLinks } from "@/app/(app)/invoices/actions";
import { getShow } from "@/lib/business";
import type { FinanceDb } from "@/lib/supabase";
import { rows } from "@corex/product/queries";
import { words } from "@/words";

const W = words.selling;

export function SideCard({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className={`${CARD} p-4 sm:p-5`}>
      {title ? <h2 className="mb-2.5 text-[15px] font-semibold">{title}</h2> : null}
      {children}
    </section>
  );
}

/** One press: something small that is done at once. */
export function OnePress({
  action,
  fields,
  children,
  variant = "primary",
}: {
  action: React.ComponentProps<typeof ActionForm>["action"];
  fields: Record<string, string>;
  children: React.ReactNode;
  variant?: React.ComponentProps<typeof SubmitButton>["variant"];
}) {
  return (
    <ActionForm action={action} className="gap-2.5">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <SubmitButton variant={variant} className="w-full" pendingLabel={words.buttons.working}>
        {children}
      </SubmitButton>
    </ActionForm>
  );
}

/** The private link of a document: whether the customer opened it, and how to close it. */
export async function LinkCard({ db, id }: { db: FinanceDb; id: string }) {
  const [links, show] = await Promise.all([
    db
      .from("document_links")
      .select("id, created_at, last_seen_at, expires_at")
      .eq("document_id", id)
      .is("closed_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(20)
      .then(rows),
    getShow(),
  ]);
  const [newest] = links;
  if (!newest) return null;
  const seen = links
    .flatMap((l) => l.last_seen_at ?? [])
    .sort()
    .at(-1);
  return (
    <SideCard title={W.links}>
      <p>{seen ? W.linkSeen(show.day(seen)) : W.linkNotSeen(show.day(newest.created_at))}</p>
      <p className="mb-3 text-sm text-muted">{W.linkUntil(show.day(newest.expires_at))}</p>
      <ConfirmAction
        action={closeLinks}
        fields={{ id }}
        triggerLabel={W.closeLinks}
        title={W.closeAsk}
        description={W.closeAbout}
        confirmLabel={W.closeLinks}
      />
    </SideCard>
  );
}
