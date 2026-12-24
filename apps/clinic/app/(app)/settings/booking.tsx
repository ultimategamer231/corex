import { appAddress } from "@corex/product/address";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { QrCode } from "@corex/product/components/qr-code";
import { longDay, money, todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { Check, Circle } from "lucide-react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { daysText, WEEKDAYS } from "@/lib/booking";
import { loadClinicians, majorText } from "@/lib/clinic";
import { getFeatures } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import type { Session } from "@/lib/session";
import {
  addDayOff,
  removeDayOff,
  removeOnlineService,
  saveBookingDeposit,
  saveBookingDoctor,
  saveBookingTimes,
  saveOnlineService,
} from "./booking-actions";

/** What patients can book from their phone, and when. */
export async function BookingSettings({
  session: { supabase },
  demo,
}: {
  session: Session;
  demo: boolean;
}) {
  const { timezone } = await getSettings();
  const today = todayIso(timezone);
  const [{ on }, rules, hours, bookable, off, clinicians, services, address] = await Promise.all([
    getFeatures(),
    supabase
      .from("clinic_rules")
      .select(
        "slot_minutes, booking_days, booking_notice_hours, bring_note, deposit_minor, deposit_currency, deposit_number",
      )
      .maybeSingle()
      .then(rows),
    supabase.from("opening_hours").select("id, opens, closes").order("id").then(rows),
    supabase.from("booking_doctors").select("doctor_id, weekdays").order("id").then(rows),
    supabase
      .from("days_off")
      .select("id, day, doctor_id, reason")
      .gte("day", today)
      .order("day")
      .order("id")
      .limit(200)
      .then(rows),
    loadClinicians(supabase),
    supabase
      .from("services")
      .select("id, name, price_minor, currency, online, online_name, online_hint")
      .eq("active", true)
      .eq("kind", "service")
      .order("name")
      .order("id")
      .then(rows),
    appAddress(),
  ]);
  const online = services.filter((s) => s.online);
  const days = new Map(bookable.map((d) => [d.doctor_id, d.weekdays]));
  const names = new Map(clinicians.map((c) => [c.id, c.name]));
  const open = new Map(hours.map((h) => [h.id, h]));
  const link = `${address}/book`;
  const deposit = on.has("booking_deposit");
  const steps = [
    { done: hours.length > 0, text: "Opening hours" },
    { done: bookable.some((d) => names.has(d.doctor_id)), text: "A doctor who can be booked" },
    { done: online.length > 0, text: "A service on the page" },
    ...(deposit
      ? [{ done: Boolean(rules?.deposit_minor), text: "The deposit and where to send it" }]
      : []),
  ];
  const ready = steps.every((s) => s.done);
  const save = (label: string) =>
    demo ? null : (
      <div>
        <SubmitButton variant="secondary">{label}</SubmitButton>
      </div>
    );
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <Panel
        id="booking-page"
        title="The booking page"
        caption="Share the link on WhatsApp and Facebook, or print the code for the wall."
        className="xl:col-span-2"
      >
        {!on.has("online_booking") ? (
          <Alert tone="warning">
            Online booking is switched off under Features, so patients see that the page is closed.
          </Alert>
        ) : ready ? null : (
          <div className="flex flex-col gap-2 rounded-xl bg-warning-subtle p-4">
            <p className="font-semibold text-warning">The page opens when these are filled in:</p>
            <ul className="flex flex-col gap-1">
              {steps.map((s) => (
                <li key={s.text} className="flex items-center gap-2">
                  {s.done ? (
                    <Check aria-hidden="true" className="size-4 text-primary" />
                  ) : (
                    <Circle aria-hidden="true" className="size-4 text-warning" />
                  )}
                  {s.text}
                  <span className="sr-only">{s.done ? " is done" : " is missing"}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-5">
          <QrCode text={link} label="Code that opens the booking page" className="size-36" />
          <div className="flex min-w-0 flex-1 basis-56 flex-col items-start gap-3">
            <p className="font-semibold break-all">{link}</p>
            <a
              className={buttonVariants({ variant: "secondary" })}
              href="/book"
              target="_blank"
              rel="noopener"
            >
              See it as a patient<span className="sr-only"> (opens a new tab)</span>
            </a>
          </div>
        </div>
      </Panel>

      <Panel
        id="booking-times"
        title="Hours"
        caption="Leave a day empty when the center is closed."
      >
        <ActionForm action={saveBookingTimes} resetOnSuccess={false} aria-label="Hours">
          <fieldset disabled={demo} className="flex min-w-0 flex-col gap-4">
            <legend className="sr-only">Opening hours</legend>
            {WEEKDAYS.map((name, i) => {
              const h = open.get(i + 1);
              return (
                <div key={name} role="group" aria-label={name} className="flex flex-col gap-1.5">
                  <p aria-hidden="true" className="font-semibold">
                    {name}
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <FormField name={`opens_${i + 1}`} label="Opens">
                      <Input type="time" defaultValue={h?.opens.slice(0, 5) ?? ""} />
                    </FormField>
                    <FormField name={`closes_${i + 1}`} label="Closes">
                      <Input type="time" defaultValue={h?.closes.slice(0, 5) ?? ""} />
                    </FormField>
                  </div>
                </div>
              );
            })}
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField name="slot_minutes" label="One visit takes" required>
                <Select defaultValue={rules?.slot_minutes ?? 20}>
                  {[10, 15, 20, 30, 45, 60].map((m) => (
                    <option key={m} value={m}>
                      {m} minutes
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField name="booking_days" label="Days ahead" required>
                <Input inputMode="numeric" defaultValue={rules?.booking_days ?? 14} />
              </FormField>
              <FormField name="notice_hours" label="Hours before" required>
                <Input inputMode="numeric" defaultValue={rules?.booking_notice_hours ?? 2} />
              </FormField>
            </div>
            <FormField
              name="bring_note"
              label="What patients should bring"
              hint="Shown after somebody has booked."
            >
              <Textarea rows={2} maxLength={500} defaultValue={rules?.bring_note ?? ""} />
            </FormField>
            {save("Save the hours")}
          </fieldset>
        </ActionForm>
      </Panel>

      <div className="flex flex-col gap-4">
        <Panel
          id="booking-doctors"
          title="Doctors and their days"
          caption="Patients see the doctor's name. Without a day, a doctor is not on the page."
        >
          <ul className="-my-4 flex flex-col divide-y divide-border">
            {clinicians.map((c) => (
              <li key={c.id} className="py-4">
                <ActionForm
                  action={saveBookingDoctor}
                  resetOnSuccess={false}
                  aria-label={`Days of ${c.name}`}
                >
                  <fieldset disabled={demo} className="flex min-w-0 flex-col gap-2">
                    <legend className="font-semibold">{c.name}</legend>
                    <p className="text-[15px] text-ink-soft">
                      {days.has(c.id) ? daysText(days.get(c.id) ?? []) : "Not on the page"}
                    </p>
                    <input type="hidden" name="doctor" value={c.id} />
                    {demo ? null : (
                      <>
                        <div className="flex flex-wrap gap-x-4">
                          {WEEKDAYS.map((name, i) => (
                            <label key={name} className="flex min-h-11 min-w-11 items-center gap-2">
                              <input
                                type="checkbox"
                                name="weekday"
                                value={i + 1}
                                defaultChecked={days.get(c.id)?.includes(i + 1)}
                                className="size-5 accent-primary"
                              />
                              <span aria-hidden="true">{name.slice(0, 3)}</span>
                              <span className="sr-only">{name}</span>
                            </label>
                          ))}
                        </div>
                        <div>
                          <SubmitButton variant="secondary" size="sm">
                            Save<span className="sr-only"> the days of {c.name}</span>
                          </SubmitButton>
                        </div>
                      </>
                    )}
                  </fieldset>
                </ActionForm>
              </li>
            ))}
          </ul>
          {clinicians.length ? null : <p className="text-muted">Add a doctor under Users first.</p>}
        </Panel>

        <Panel
          id="booking-services"
          title="What patients can choose"
          caption="Use words patients know: See a doctor, not Consultation."
        >
          {online.length ? (
            <ul aria-label="On the page" className="-mt-2 flex flex-col divide-y divide-border">
              {online.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{s.online_name ?? s.name}</p>
                    <p className="text-[15px] text-ink-soft">
                      {[s.online_hint, `${s.name}, ${money(s.price_minor, s.currency)}`]
                        .filter(Boolean)
                        .join(". ")}
                    </p>
                  </div>
                  {demo ? null : (
                    <ConfirmAction
                      action={removeOnlineService}
                      fields={{ id: s.id }}
                      triggerLabel={
                        <>
                          Take off<span className="sr-only">: {s.online_name ?? s.name}</span>
                        </>
                      }
                      title={`Take ${s.online_name ?? s.name} off the page?`}
                      description="Bookings already made stay."
                      confirmLabel="Take off"
                    />
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          {demo ? null : (
            <ActionForm action={saveOnlineService} aria-label="Put a service on the page">
              <FormField name="id" label="Service from the price list" required>
                <Select defaultValue="">
                  <option value="">Choose a service</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}, {money(s.price_minor, s.currency)}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField name="online_name" label="Name patients see" required>
                <Input maxLength={60} autoComplete="off" />
              </FormField>
              <FormField name="online_hint" label="One line about it">
                <Input maxLength={80} autoComplete="off" />
              </FormField>
              {save("Put it on the page")}
            </ActionForm>
          )}
        </Panel>

        {deposit ? (
          <Panel
            id="booking-deposit"
            title="Deposit"
            caption="Patients send it before they book. The cashier checks each one."
          >
            <ActionForm action={saveBookingDeposit} resetOnSuccess={false} aria-label="Deposit">
              <fieldset disabled={demo} className="flex min-w-0 flex-col gap-4">
                <legend className="sr-only">Deposit</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField name="amount" label="Amount" required>
                    <Input
                      inputMode="decimal"
                      autoComplete="off"
                      defaultValue={rules?.deposit_minor ? majorText(rules.deposit_minor) : ""}
                    />
                  </FormField>
                  <FormField name="currency" label="Currency" required>
                    <Select defaultValue={rules?.deposit_currency ?? "USD"}>
                      <option value="USD">USD</option>
                      <option value="LRD">LRD</option>
                    </Select>
                  </FormField>
                </div>
                <FormField
                  name="number"
                  label="Mobile money number"
                  hint="The center's own number, for example 0770 000 000 (Orange Money)."
                  required
                >
                  <Input autoComplete="off" defaultValue={rules?.deposit_number ?? ""} />
                </FormField>
                {save("Save the deposit")}
              </fieldset>
            </ActionForm>
          </Panel>
        ) : null}

        <Panel id="days-off" title="Days off" caption="A holiday, or a doctor who is away.">
          {off.length ? (
            <ul aria-label="Days off" className="-mt-2 flex flex-col divide-y divide-border">
              {off.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{longDay(d.day)}</p>
                    <p className="text-[15px] text-ink-soft">
                      {[
                        d.doctor_id
                          ? `${names.get(d.doctor_id) ?? "Former doctor"} is away`
                          : "The center is closed",
                        d.reason,
                      ]
                        .filter(Boolean)
                        .join(": ")}
                    </p>
                  </div>
                  {demo ? null : (
                    <ConfirmAction
                      action={removeDayOff}
                      fields={{ id: d.id }}
                      triggerLabel={
                        <>
                          Remove<span className="sr-only">: {longDay(d.day)}</span>
                        </>
                      }
                      title={`Open ${longDay(d.day)} again?`}
                      description="Patients can book this day again."
                      confirmLabel="Open it again"
                      variant="primary"
                    />
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">No days off are planned.</p>
          )}
          {demo ? null : (
            <ActionForm action={addDayOff} aria-label="Add a day off">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField name="day" label="Day" required>
                  <Input type="date" min={today} />
                </FormField>
                <FormField name="doctor" label="Who">
                  <Select defaultValue="">
                    <option value="">The whole center</option>
                    {clinicians.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>
              <FormField name="reason" label="Reason">
                <Input maxLength={120} autoComplete="off" />
              </FormField>
              {save("Add the day off")}
            </ActionForm>
          )}
        </Panel>
      </div>
    </div>
  );
}
