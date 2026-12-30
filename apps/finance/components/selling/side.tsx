// The cards beside a document.
import type * as React from "react";
import { CARD } from "@/components/card";
import { ActionForm, ConfirmAction, FormField, SubmitButton } from "@/components/action-form";
import { closeLinks } from "@/app/(app)/invoices/actions";
import { forgetMessage, sendAgain } from "@/app/(app)/invoices/message-actions";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { Input } from "@corex/ui/components/input";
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
  size,
}: {
  action: React.ComponentProps<typeof ActionForm>["action"];
  fields: Record<string, string>;
  children: React.ReactNode;
  variant?: React.ComponentProps<typeof SubmitButton>["variant"];
  size?: React.ComponentProps<typeof SubmitButton>["size"];
}) {
  return (
    <ActionForm action={action} className="gap-2.5">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <SubmitButton
        variant={variant}
        size={size}
        className="w-full"
        pendingLabel={words.buttons.working}
      >
        {children}
      </SubmitButton>
    </ActionForm>
  );
}

const LOOK: Record<string, React.ComponentProps<typeof State>["look"]> = {
  sent: "done",
  opened: "quiet",
  not_needed: "quiet",
  failed: "wrong",
};

/** What was sent of a document, and what did not go out. */
export async function SentCard({ db, id }: { db: FinanceDb; id: string }) {
  const [messages, show] = await Promise.all([
    db
      .from("messages")
      .select("id, channel, reminder, to_address, state, problem, created_at")
      .eq("document_id", id)
      .neq("state", "not_needed")
      .order("created_at", { ascending: false })
      .limit(20)
      .then(rows),
    getShow(),
  ]);
  if (messages.length === 0) return null;
  return (
    <SideCard title={W.history}>
      <ul className="-my-2.5 max-h-96 divide-y divide-border overflow-y-auto">
        {messages.map((m) => (
          <li key={m.id} className="py-2.5">
            <p>
              {(m.reminder ? W.reminderBy : W.sentBy)[m.channel as "email" | "whatsapp"](
                show.shortDay(m.created_at),
              )}
            </p>
            {m.to_address ? <p className="text-sm break-words text-muted">{m.to_address}</p> : null}
            {m.channel === "email" && m.state !== "sent" ? <MessageState state={m.state} /> : null}
            {m.state === "failed" ? <Again id={m.id} to={m.to_address} why={m.problem} /> : null}
          </li>
        ))}
      </ul>
    </SideCard>
  );
}
export const MessageState = ({ state }: { state: string }) => (
  <State look={LOOK[state] ?? "waits"}>
    {W.messageState[state as keyof typeof W.messageState]}
  </State>
);

/** An email that did not go out: why, and to try again or put it away. */
export function Again({ id, to, why }: { id: string; to: string; why: string | null }) {
  return (
    <div className="mt-1 flex flex-col gap-2">
      {why ? <p className="text-sm text-danger">{why}</p> : null}
      <div className="flex flex-wrap items-start gap-2">
        <DialogForm
          action={sendAgain}
          button={W.sendAgain}
          save={W.sendEmail}
          saving={W.sending}
          small
          title={W.sendAgain}
          about={W.sendAgainAbout}
        >
          <input type="hidden" name="id" value={id} />
          <FormField name="email" label={W.emailTo} required>
            <Input type="email" maxLength={254} autoComplete="off" defaultValue={to} />
          </FormField>
        </DialogForm>
        <OnePress action={forgetMessage} fields={{ id }} variant="ghost" size="sm">
          {W.forget}
        </OnePress>
      </div>
    </div>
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
