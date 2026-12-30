import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Input } from "@corex/ui/components/input";
import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { ConfirmAction, FormField } from "@/components/action-form";
import { Card, CardHead } from "@/components/card";
import { Ten } from "@/components/home/ten";
import { PageHeader } from "@/components/page-head";
import { BackupForm } from "@/components/settings/backup-form";
import { DemoNote } from "@/components/settings/demo-note";
import { DeviceRules } from "@/components/settings/device-rules";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { must } from "@/lib/action";
import { getShow } from "@/lib/business";
import { fullName } from "@/lib/invoice-name";
import { getSettings } from "@/lib/org";
import { OWNER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { loadLook } from "@/lib/look";
import type { Show } from "@/lib/show";
import type { FinanceDb } from "@/lib/supabase";
import { words } from "@/words";
import { answerDevice, closeDevice, renameDevice } from "./actions";

const W = words.device.settings;
export const metadata: Metadata = { title: W.title };

const people = z.array(
  z.object({
    user: z.string(),
    name: z.string(),
    heard: z.string().nullable(),
    waiting: z.number(),
    oldest: z.string().nullable(),
    opens_with: z.enum(["finger", "password", "pin"]).nullable(),
  }),
);
const load = async (db: FinanceDb) =>
  must(await db.rpc("device_list")).map((d) => ({ ...d, people: people.parse(d.people) }));
type Device = Awaited<ReturnType<typeof load>>[number];
/** After so long without a word a device is one to ask about (FIN-43). */
const SILENT = 2 * 86_400_000;

/** Phones and computers that keep the books. The Owner decides, an Admin may look. */
export default async function DevicesPage() {
  const { supabase, member } = await requireRoles(OWNER);
  const [devices, rules, show, look, { timezone }] = await Promise.all([
    load(supabase),
    supabase.from("device_rules").select("*").single().then(rows),
    getShow(),
    loadLook(supabase),
    getSettings(),
  ]);
  const owner = member.roles.includes("owner");
  const used = devices.filter((d) => d.state === "allowed" && !d.closed_at);
  const day = (time: string) =>
    show.shortDay(new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date(time)));
  const next = used.find((d) => d.id === rules.holder_id);
  // Read once, so every row is measured by the same moment.
  const now = new Date().getTime();
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about}
        back={{ href: "/settings", label: words.setup.back }}
      />
      <DemoNote />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card aria-labelledby="devices">
          <CardHead id="devices" title={W.used(used.length, rules.most)} line />
          {devices.length === 0 ? (
            <p className="px-4 py-5 text-muted sm:px-6">{W.none}</p>
          ) : (
            <Ten
              label={W.title}
              items={devices.map((d) => (
                <Row
                  key={d.id}
                  device={d}
                  {...{ owner, day, show, now }}
                  prefix={look.invoice_prefix}
                />
              ))}
            />
          )}
        </Card>
        <div className="grid gap-5">
          <Card aria-labelledby="device-rules" className="gap-4 p-4 sm:p-6">
            <h2 id="device-rules" className="font-display text-[19px] font-bold">
              {W.rules}
            </h2>
            {rules.asked_back && next ? <Alert tone="info">{W.rulesLater(next.name)}</Alert> : null}
            {owner ? null : <p className="text-muted">{W.ownerOnly}</p>}
            <DeviceRules
              owner={owner}
              keepDays={rules.keep_days}
              numbers={rules.next_numbers ?? rules.numbers}
              holder={(rules.asked_back ? rules.next_holder_id : rules.holder_id) ?? ""}
              devices={used.map(({ id, name }) => ({ id, name }))}
            />
          </Card>
          {owner ? <BackupForm /> : null}
        </div>
      </div>
    </>
  );
}

function Row({
  device: d,
  owner,
  prefix,
  day,
  now,
}: {
  device: Device;
  owner: boolean;
  prefix: string;
  day: (time: string) => string;
  show: Show;
  now: number;
}) {
  const state = d.closed_at ? "closed" : (d.state as "asked" | "allowed" | "refused" | "closed");
  const number = (n: number) => fullName(`${prefix}${d.series}-`, n);
  const missing = d.missing.map(Number).map(number);
  const list = missing.slice(0, 3).join(", ");
  const facts = [
    d.last_invoice > 0 && [W.numbers, number(d.last_invoice)],
    state === "allowed" && [W.last, d.heard_at ? day(d.heard_at) : W.never],
  ].filter((f): f is [string, string] => Boolean(f));
  const silent = state === "allowed" && d.heard_at && now - Date.parse(d.heard_at) > SILENT;
  return (
    <li className="flex flex-col gap-2 px-4 py-3.5 sm:px-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-[17px] font-semibold">{d.name}</p>
        <State look={state === "allowed" ? "done" : state === "asked" ? "waits" : "quiet"}>
          {W.states[state]}
        </State>
        {silent ? <State look="waits">{W.silent}</State> : null}
        {d.holds ? <State look="quiet">{W.holds}</State> : null}
      </div>
      {state === "asked" ? (
        <p className="text-[15px] text-muted">{W.askedBy(d.asked_name, day(d.created_at))}</p>
      ) : null}
      {facts.length > 0 ? (
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
          {facts.map(([label, value]) => (
            <div key={label} className="flex gap-1.5">
              <dt className="text-muted">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {d.people.length > 0 ? (
        <ul className="text-[15px]">
          {d.people.map((p) => (
            <li key={p.user} className="flex flex-wrap gap-x-2">
              <span className="font-medium">{p.name}</span>
              <span className="text-muted">{p.opens_with ? W.opens[p.opens_with] : W.noLock}</span>
              {p.waiting > 0 && p.oldest ? (
                <span className="font-medium text-warning">
                  {`${W.waits}: ${W.unsent(p.waiting, day(p.oldest))}`}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {missing.length > 0 ? (
        <p className="text-[15px] text-warning">
          {d.missing_count > 3 ? W.missingMore(list, d.missing_count - 3) : W.missing(list)}
        </p>
      ) : null}
      {d.waiting_here > 0 ? (
        <Link
          href="/attention"
          className="inline-flex min-h-11 items-center self-start text-[15px] font-medium text-warning underline underline-offset-[3px]"
        >
          {W.waitingHere(d.waiting_here)}
        </Link>
      ) : null}
      {d.closed_reason ? <p className="text-[15px] text-muted">{d.closed_reason}</p> : null}
      {owner && (state === "asked" || state === "allowed") ? (
        <div className="mt-1 flex flex-wrap gap-2.5">
          {state === "asked" ? (
            <>
              <ConfirmAction
                action={answerDevice}
                fields={{ id: d.id, answer: "yes" }}
                triggerLabel={W.yes}
                triggerVariant="primary"
                variant="primary"
                title={W.yesAsk(d.name)}
                description={W.yesAbout}
                confirmLabel={W.yes}
              />
              <ConfirmAction
                action={answerDevice}
                fields={{ id: d.id, answer: "no" }}
                triggerLabel={W.no}
                title={W.noAsk(d.name)}
                description={W.noAbout}
                confirmLabel={W.no}
              />
            </>
          ) : (
            <>
              <DialogForm action={renameDevice} button={W.rename} small title={W.rename}>
                <input type="hidden" name="id" value={d.id} />
                <FormField name="name" label={words.device.start.name} required>
                  <Input maxLength={60} autoComplete="off" defaultValue={d.name} />
                </FormField>
              </DialogForm>
              <ConfirmAction
                action={closeDevice}
                fields={{ id: d.id }}
                triggerLabel={W.close}
                title={W.closeTitle(d.name)}
                description={W.closeAbout}
                confirmLabel={W.close}
                reasonLabel={W.closeWhy}
              />
            </>
          )}
        </div>
      ) : null}
    </li>
  );
}
