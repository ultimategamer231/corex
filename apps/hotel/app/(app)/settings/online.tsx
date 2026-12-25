import { appAddress } from "@corex/product/address";
import { QrCode } from "@corex/product/components/qr-code";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { Textarea } from "@corex/ui/components/textarea";
import { ExternalLink } from "lucide-react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { Tick } from "@/components/tick";
import { getFeatures } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { OWNER } from "@/lib/roles";
import { getRules } from "@/lib/rules";
import { requireRoles } from "@/lib/session";
import { saveOnline } from "./online-actions";

/** What guests can book from their phone (docs/hotel-plan.md, H7). */
export async function BookingPageSettings() {
  const { supabase } = await requireRoles(OWNER);
  const [{ on }, rules, { orgName }, types, address] = await Promise.all([
    getFeatures(),
    getRules(),
    getSettings(),
    supabase
      .from("room_types")
      .select("id, name, online")
      .eq("active", true)
      .order("price_minor")
      .order("name")
      .then(rows),
    appAddress(),
  ]);
  if (!on.has("online_booking"))
    return (
      <Alert tone="info" className="max-w-3xl">
        The booking page is switched off. Switch it on under Features first.
      </Alert>
    );
  const link = `${address}/book`;
  const deposit = on.has("booking_deposit");
  const number = { type: "number", inputMode: "numeric" } as const;
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <Panel
        id="online"
        title="What guests can book"
        caption="Guests see free room types and prices. Never names, room numbers or how full you are."
      >
        <ActionForm action={saveOnline} resetOnSuccess={false} aria-label="Booking page">
          {deposit && !rules.online_pay_to ? (
            <Alert tone="warning">
              Write down where the deposit goes. Until then the page asks for no deposit.
            </Alert>
          ) : null}
          {deposit ? (
            <FormField
              name="pay_to"
              label="Where guests send the deposit"
              hint="Guests read it like this. The deposit is the first night."
            >
              <Input
                defaultValue={rules.online_pay_to ?? ""}
                maxLength={120}
                placeholder="+231 77 000 0000 (mobile money)"
                autoComplete="off"
              />
            </FormField>
          ) : (
            <Alert tone="warning">
              Without a deposit anybody can take rooms and not come. Switch on the booking deposit
              under Features.
            </Alert>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            {deposit ? (
              <FormField
                name="hold_hours"
                label="Hold an unpaid room, hours"
                hint="Then it is free again."
                required
              >
                <Input {...number} min={1} max={72} defaultValue={rules.online_hold_hours} />
              </FormField>
            ) : (
              <input type="hidden" name="hold_hours" value={rules.online_hold_hours} />
            )}
            <FormField name="days" label="Book ahead, days" hint="At most." required>
              <Input {...number} min={1} max={730} defaultValue={rules.online_days} />
            </FormField>
            <FormField name="nights" label="Longest stay, nights" hint="At most." required>
              <Input {...number} min={1} max={366} defaultValue={rules.online_nights} />
            </FormField>
          </div>
          <fieldset className="flex flex-col gap-1">
            <legend className="text-[15px] font-semibold">Room types on the page</legend>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {types.map((t) => (
                <Tick
                  key={t.id}
                  name="types"
                  value={t.id}
                  label={t.name}
                  defaultChecked={t.online}
                />
              ))}
            </div>
          </fieldset>
          <FormField
            name="note"
            label="Good to know"
            hint="Guests see it with their booking: breakfast, parking, the way to you."
          >
            <Textarea defaultValue={rules.online_note ?? ""} maxLength={500} rows={3} />
          </FormField>
          <SubmitButton className="self-start">Save the booking page</SubmitButton>
        </ActionForm>
      </Panel>
      <Panel
        id="link"
        title="The address of your page"
        caption="For WhatsApp, Facebook, a sign or your card"
      >
        <div className="flex flex-col gap-4">
          <p className="font-semibold break-all">{link}</p>
          <div className="flex flex-wrap gap-2">
            <CopyLink link={link} />
            <a
              href="/book"
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              <ExternalLink aria-hidden="true" />
              Open it<span className="sr-only"> (opens a new tab)</span>
            </a>
          </div>
          <QrCode
            text={link}
            label={`Code that opens the booking page of ${orgName}`}
            className="mx-auto w-full max-w-56"
          />
        </div>
      </Panel>
    </div>
  );
}
