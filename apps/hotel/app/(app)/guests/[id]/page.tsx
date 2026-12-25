import { formatPhone } from "@corex/core/phone";
import { money } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { PageHeader } from "@corex/ui/components/page-header";
import { CalendarPlus, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Back, Facts, Lines } from "@/components/bits";
import { FormDialog } from "@/components/form-dialog";
import { EventBadge } from "@/components/event-look";
import { StateBadge } from "@/components/state-badge";
import { IdFields } from "@/components/id-fields";
import { whenWords } from "@/lib/events";
import { getToday } from "@/lib/today";
import { getFeatures } from "@/lib/feature-state";
import { stayWords } from "@/lib/days";
import { getSettings } from "@/lib/org";
import { DESK, OWNER } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { forgetGuest, saveId } from "../../house-actions";
import { IdNumber } from "../id-number";
import { saveGuest } from "../actions";
import { GuestFields } from "../guest-fields";

export const metadata: Metadata = { title: "Guest" };

export default async function GuestPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, member } = await requireRoles(DESK);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [guest, bookings, { baseCurrency, timezone }, { on }, hasId, events] = await Promise.all([
    supabase.from("guests").select("*").eq("id", id).maybeSingle().then(rows),
    selectAll((from, to) =>
      supabase
        .from("booking_list")
        .select("*")
        .eq("guest_id", id)
        .order("from_date", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    getSettings(),
    getFeatures(),
    supabase.rpc("has_id", { p_guest: id }).then(rows),
    supabase
      .from("event_list")
      .select("*")
      .eq("guest_id", id)
      .order("starts_at", { ascending: false })
      .limit(100)
      .then(rows),
  ]);
  if (!guest) notFound();
  const today = await getToday();
  const open = bookings.some((b) => b.status === "booked" || b.status === "in");
  const stays = bookings.filter((b) => b.status === "in" || b.status === "out");
  return (
    <>
      <Back href="/guests">Guests</Back>
      <PageHeader
        title={guest.name}
        description={
          stays.length === 0
            ? "Has not stayed here yet"
            : `Stayed here ${stays.length === 1 ? "once" : `${stays.length} times`}`
        }
        actions={
          <>
            <FormDialog
              trigger={
                <>
                  <Pencil aria-hidden="true" />
                  Change
                </>
              }
              title="Change this guest"
              description="Old bookings and bills show the new name too."
              action={saveGuest}
            >
              <GuestFields guest={guest} />
            </FormDialog>
            <Link
              href={`/bookings/new?guest=${guest.id}`}
              className={buttonVariants({ variant: "accent" })}
            >
              <CalendarPlus aria-hidden="true" />
              New booking
            </Link>
          </>
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <Panel id="bookings" title="Bookings and stays">
          {bookings.length === 0 ? (
            <p className="text-[15px] text-ink-soft">Nothing yet.</p>
          ) : (
            <Lines>
              {bookings.map((b) => (
                <li
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/bookings/${b.id}`}
                      className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      {stayWords(b.from_date ?? "", b.until_date ?? "", b.day_use ?? false)}
                    </Link>
                    <p className="-mt-2 text-sm text-ink-soft">
                      {b.rooms === 1 ? "Room" : "Rooms"} {b.room_numbers}, {b.number},{" "}
                      {b.from_date?.slice(0, 4)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold tabular-nums">
                      {money(b.total_minor, baseCurrency)}
                    </span>
                    <StateBadge status={b.status} holdUntil={b.hold_until} />
                  </div>
                </li>
              ))}
            </Lines>
          )}
        </Panel>
        <div className="flex min-w-0 flex-col gap-6">
          {on.has("halls") && events.length > 0 ? (
            <Panel id="events" title="Events">
              <Lines>
                {events.map((e) => (
                  <li key={e.id} className="flex flex-col items-start gap-1 py-3">
                    <Link
                      href={`/halls/${e.id}`}
                      className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      {e.name}
                    </Link>
                    <p className="-mt-2 text-sm text-ink-soft">
                      {whenWords(e.starts_at ?? "", e.ends_at ?? "", timezone)}, {e.hall_name}
                    </p>
                    <EventBadge event={e} today={today} />
                  </li>
                ))}
              </Lines>
            </Panel>
          ) : null}
          <Panel id="contact" title="Contact">
            <Facts
              rows={[
                ["Phone", guest.phone ? formatPhone(guest.phone) : "None"],
                ["Email", guest.email ?? "None"],
                ["Messages", guest.messages_ok ? "Agreed" : "Not agreed"],
                ...(guest.note ? ([["To know", guest.note]] as [string, string][]) : []),
              ]}
            />
          </Panel>
          {on.has("id_numbers") || hasId ? (
            <Panel id="id" title="ID number" caption="Every time somebody opens it is written down">
              <div className="flex flex-col gap-3">
                {hasId ? (
                  <IdNumber guest={id} />
                ) : (
                  <p className="text-[15px] text-ink-soft">None saved.</p>
                )}
                <FormDialog
                  size="sm"
                  className="self-start"
                  trigger={hasId ? "Change or remove it" : "Save an ID number"}
                  title="ID number"
                  description="An empty number removes the old one."
                  action={saveId}
                >
                  <input type="hidden" name="id" value={id} />
                  <IdFields />
                </FormDialog>
              </div>
            </Panel>
          ) : null}
          {memberHas(member, OWNER) && !open ? (
            <ConfirmAction
              action={forgetGuest}
              fields={{ id }}
              triggerLabel="Remove this person's details"
              title={`Remove ${guest.name}?`}
              description="Name, phone number, email, notes and ID number are gone for good. Stays and bills stay, without the name."
              confirmLabel="Remove the details"
            />
          ) : null}
        </div>
      </div>
    </>
  );
}
