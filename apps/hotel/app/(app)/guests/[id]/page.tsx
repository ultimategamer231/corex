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
import { StateBadge } from "@/components/state-badge";
import { stayWords } from "@/lib/days";
import { getSettings } from "@/lib/org";
import { DESK } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { saveGuest } from "../actions";
import { GuestFields } from "../guest-fields";

export const metadata: Metadata = { title: "Guest" };

export default async function GuestPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(DESK);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [guest, bookings, { baseCurrency }] = await Promise.all([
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
  ]);
  if (!guest) notFound();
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
      </div>
    </>
  );
}
