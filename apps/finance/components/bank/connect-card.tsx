import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { askBank, connectBank, disconnectBank } from "@/app/(app)/accounts/bank-actions";
import { ActionForm, ConfirmAction, FormField, SubmitButton } from "@/components/action-form";
import { Card, CardHead } from "@/components/card";
import { companies } from "@/lib/bank/connect";
import { localDay } from "@/lib/bank/data";
import { getShow } from "@/lib/business";
import { OWNER } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { words } from "@/words";

const W = words.bank;

/** Shown only where a company can be connected (lib/bank/connect.ts). The key is never read back. */
export async function ConnectCard({ account }: { account: string }) {
  const list = companies();
  if (list.length === 0) return null;
  const [{ supabase, member }, show] = await Promise.all([getSession(), getShow()]);
  const { data } = await supabase
    .from("connections")
    .select("company, state, last_at, problem")
    .eq("account_id", account)
    .maybeSingle();
  const owner = memberHas(member, OWNER);
  if (data?.state === "on")
    return (
      <Card aria-labelledby="connect-title">
        <CardHead
          id="connect-title"
          title={list.find((c) => c.id === data.company)?.name ?? W.connected}
        >
          <div className="flex flex-wrap items-start gap-3">
            <ActionForm action={askBank} resetOnSuccess={false} aria-label={W.fetch}>
              <input type="hidden" name="account" value={account} />
              <SubmitButton variant="secondary" size="sm" pendingLabel={W.fetching}>
                {W.fetch}
              </SubmitButton>
            </ActionForm>
            {owner ? (
              <ConfirmAction
                action={disconnectBank}
                fields={{ account }}
                triggerLabel={W.disconnect}
                title={W.disconnectAsk}
                description={W.disconnectAbout}
                confirmLabel={W.disconnect}
              />
            ) : null}
          </div>
          <p className="w-full text-[15px] text-muted">
            {[
              W.connected,
              data.last_at ? W.lastAsked(show.day(await localDay(data.last_at))) : "",
              data.problem
                ? data.problem === "refused"
                  ? W.errors.refused
                  : W.errors.connection
                : "",
            ]
              .filter(Boolean)
              .map((t) => t.replace(/\.$/, ""))
              .join(". ")}
            .
          </p>
        </CardHead>
      </Card>
    );
  if (!owner) return null;
  return (
    <Card aria-labelledby="connect-title">
      <CardHead id="connect-title" title={W.connect}>
        <p className="w-full text-[15px] text-muted">{W.connectAbout}</p>
      </CardHead>
      <ActionForm action={connectBank} aria-label={W.connect} className="px-4 pb-5 sm:px-6">
        <input type="hidden" name="account" value={account} />
        <div className="grid max-w-3xl items-start gap-4 sm:grid-cols-2">
          <FormField name="company" label={W.company} required>
            <Select>
              {list.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField name="key" label={W.key} hint={W.keyHint} required>
            <Input type="password" autoComplete="off" maxLength={500} />
          </FormField>
          <div>
            <SubmitButton variant="secondary">{W.connectButton}</SubmitButton>
          </div>
        </div>
      </ActionForm>
    </Card>
  );
}
