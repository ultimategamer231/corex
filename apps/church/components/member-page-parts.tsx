import { ConfirmAction } from "@corex/product/components/confirm-action";
import { date } from "@corex/product/format";
import { Badge } from "@corex/ui/components/badge";
import { Input } from "@corex/ui/components/input";
import type * as React from "react";
import {
  closeMemberGiving,
  closeMemberPhone,
  openMemberGiving,
} from "@/app/(app)/members/page-actions";
import { FormField } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import { Panel } from "@/components/panel";
import type { Database } from "@/lib/supabase";

type Row = Database["church"]["Functions"]["member_phone_list"]["Returns"][number];
export type PhoneRow = Omit<Row, "seen_on" | "giving_by"> & {
  seen_on: string | null;
  giving_by: string | null;
};

const which = (p: PhoneRow) => `the ${p.label} of ${date(p.opened_on)}`;

function Phones({ phones, giving = false }: { phones: PhoneRow[]; giving?: boolean }) {
  return (
    <ul className="flex flex-col divide-y divide-border-subtle">
      {phones.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
          <div className="min-w-0 flex-1 basis-40">
            <p className="flex flex-wrap items-center gap-2 font-semibold">
              {p.label}
              {giving && p.giving_open ? <Badge variant="brand">Giving open</Badge> : null}
            </p>
            <p className="text-sm text-ink-soft">
              Since {date(p.opened_on)}
              {p.seen_on ? `, last used ${date(p.seen_on)}` : ""}
              {giving && p.giving_open && p.giving_by ? `. Opened by ${p.giving_by}` : ""}
            </p>
          </div>
          {giving ? (
            p.giving_open ? (
              <ConfirmAction
                action={closeMemberGiving}
                fields={{ phone: p.id }}
                triggerLabel={
                  <>
                    Close giving<span className="sr-only"> on {which(p)}</span>
                  </>
                }
                title="Close giving on this phone?"
                description="The rest of their page stays open. To open giving again, you need a new number from that phone."
                confirmLabel="Close giving"
              />
            ) : null
          ) : (
            <ConfirmAction
              action={closeMemberPhone}
              fields={{ phone: p.id }}
              triggerLabel={
                <>
                  Close<span className="sr-only"> {which(p)}</span>
                </>
              }
              title="Close their page on this phone?"
              description="For a phone that was lost or given away. A new link opens the page again."
              confirmLabel="Close it"
            />
          )}
        </li>
      ))}
    </ul>
  );
}

/** On the member's record: the phones that show their page, and the link for a new one. */
export function MemberPagePanel({
  phones,
  children,
}: {
  phones: PhoneRow[];
  /** The button that makes a link. */
  children?: React.ReactNode;
}) {
  return (
    <Panel title="Their own page" actions={children}>
      {phones.length === 0 ? (
        <p className="text-[15px] text-muted">
          Not open on a phone yet. It has their card, giving, events and the Bible.
        </p>
      ) : (
        <Phones phones={phones} />
      )}
    </Panel>
  );
}

/** For the treasurer: a member sees their giving on a phone only after this (CHU-16). */
export function MemberGivingPhones({
  id,
  name,
  phones,
}: {
  id: string;
  name: string;
  phones: PhoneRow[];
}) {
  return (
    <Panel
      title="On their own phone"
      actions={
        phones.some((p) => !p.giving_open) ? (
          <FormDialog
            trigger="Open giving"
            size="sm"
            title={`Open giving for ${name}`}
            description="Only with the member in front of you, or when you know their voice. On their phone, Giving shows six numbers."
            action={openMemberGiving}
            submit="Open giving"
          >
            <input type="hidden" name="member" value={id} />
            <FormField name="code" label="The six numbers" required>
              <Input inputMode="numeric" autoComplete="off" maxLength={8} />
            </FormField>
          </FormDialog>
        ) : undefined
      }
    >
      {phones.length === 0 ? (
        <p className="text-[15px] text-muted">
          No phone shows their page yet. The church office sends the link.
        </p>
      ) : (
        <Phones phones={phones} giving />
      )}
    </Panel>
  );
}
