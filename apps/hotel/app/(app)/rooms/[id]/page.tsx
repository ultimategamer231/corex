import { ConfirmAction } from "@corex/product/components/confirm-action";
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { PageHeader } from "@corex/ui/components/page-header";
import { CalendarPlus, Check, LogIn, SprayCan, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Back, Facts, Lines } from "@/components/bits";
import { FormDialog } from "@/components/form-dialog";
import { ProblemFields } from "@/components/problem-form";
import { RoomMark } from "@/components/room-look";
import { StateBadge } from "@/components/state-badge";
import { StateButton } from "@/components/state-button";
import { LOOK_LABEL, roomLook } from "@/lib/board";
import { getBoard } from "@/lib/board-data";
import { shortDay, stayWords } from "@/lib/days";
import { DESK } from "@/lib/roles";
import { floorName } from "@/lib/rooms";
import { requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";
import { freeTonightAction, reportProblem } from "../../house-actions";

export const metadata: Metadata = { title: "Room" };

export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(DESK);
  const { id } = await params;
  const [board, today] = await Promise.all([getBoard(), getToday()]);
  const room = board.find((r) => r.id === id);
  if (!room) notFound();
  const [stays, problems] = await Promise.all([
    supabase
      .from("booking_rooms")
      .select(
        "id, booking_id, guest_name, from_date, until_date, day_use, status, bookings (number, hold_until, guests (name))",
      )
      .eq("room_id", id)
      .in("status", ["booked", "in", "out"])
      .order("from_date", { ascending: false })
      .order("id")
      .limit(12)
      .then(rows),
    supabase
      .from("repairs")
      .select("id, what, reported_at, until_date")
      .eq("room_id", id)
      .is("done_at", null)
      .order("reported_at")
      .then(rows),
  ]);
  const look = roomLook(room, today);
  const empty = !room.stay_id;
  return (
    <>
      <Back href="/rooms">Room board</Back>
      <PageHeader
        title={`Room ${room.number}`}
        description={`${room.type_name}, ${floorName(room.floor).toLowerCase()}`}
        actions={
          <Link
            href={`/bookings/new?room=${id}`}
            className={buttonVariants({ variant: room.next_id ? "secondary" : "accent" })}
          >
            <CalendarPlus aria-hidden="true" />
            Book this room
          </Link>
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Panel id="now" title="Now">
            <div className="flex flex-col gap-4">
              <p className="flex items-center gap-3 text-lg font-bold">
                <RoomMark look={look} className="size-9 [&_svg]:size-5" />
                {LOOK_LABEL[look]}
              </p>
              <Facts
                rows={[
                  ...(room.stay_guest
                    ? ([["Guest", room.stay_guest]] as [string, string][])
                    : room.repair_what
                      ? ([
                          ["Repair", room.repair_what],
                          ["Until", shortDay(room.repair_until ?? "")],
                        ] as [string, string][])
                      : []),
                  [
                    "Tonight",
                    room.next_guest
                      ? `${room.next_guest}${room.next_at ? `, ${room.next_at.slice(0, 5)}` : ""}`
                      : room.blocked_tonight
                        ? "Blocked after day use or an early check-out"
                        : room.stay_id
                          ? "Taken"
                          : room.repair_id
                            ? "Cannot be used"
                            : (room.kept_why ?? "Free"),
                  ],
                ]}
              />
              <div className="flex flex-wrap gap-2">
                {room.stay_booking ? (
                  <Link
                    href={`/bookings/${room.stay_booking}`}
                    className={buttonVariants({ variant: "primary" })}
                  >
                    Open the stay
                  </Link>
                ) : null}
                {room.next_booking && empty && room.state === "clean" ? (
                  <Link
                    href={`/check-in/${room.next_booking}`}
                    className={buttonVariants({ variant: "primary" })}
                  >
                    <LogIn aria-hidden="true" />
                    Check in {room.next_guest}
                  </Link>
                ) : null}
                {empty && room.state !== "clean" ? (
                  <StateButton room={id} state="clean" variant="primary">
                    <Check aria-hidden="true" />
                    It is clean
                  </StateButton>
                ) : null}
                {empty && room.state === "dirty" ? (
                  <StateButton room={id} state="cleaning">
                    <SprayCan aria-hidden="true" />
                    Start cleaning
                  </StateButton>
                ) : null}
                {empty && room.state === "clean" ? (
                  <StateButton room={id} state="dirty">
                    <SprayCan aria-hidden="true" />
                    Clean it again
                  </StateButton>
                ) : null}
                {room.blocked_tonight && empty && room.state === "clean" ? (
                  <ConfirmAction
                    action={freeTonightAction}
                    fields={{ id }}
                    triggerSize="md"
                    triggerLabel="Sell it tonight"
                    title={`Sell room ${room.number} again tonight?`}
                    description="The guest has left and the room is clean, so somebody else can have it."
                    confirmLabel="Sell it tonight"
                    variant="primary"
                  />
                ) : null}
              </div>
            </div>
          </Panel>
          <Panel id="stays" title="Bookings and stays" caption="The newest first">
            {stays.length === 0 ? (
              <p className="text-[15px] text-ink-soft">Nothing yet.</p>
            ) : (
              <Lines>
                {stays.map((s) => (
                  <li
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/bookings/${s.booking_id}`}
                        className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
                      >
                        {s.guest_name ?? s.bookings.guests.name}
                      </Link>
                      <p className="-mt-2 text-sm text-ink-soft">
                        {stayWords(s.from_date, s.until_date, s.day_use)}, {s.bookings.number}
                      </p>
                    </div>
                    <StateBadge status={s.status} holdUntil={s.bookings.hold_until} />
                  </li>
                ))}
              </Lines>
            )}
          </Panel>
        </div>
        <Panel
          id="problems"
          title="Problems"
          link={problems.length > 0 ? { href: "/repairs", label: "Repairs" } : undefined}
        >
          <div className="flex flex-col gap-4">
            {problems.length === 0 ? (
              <p className="text-[15px] text-ink-soft">Nothing is broken.</p>
            ) : (
              <Lines>
                {problems.map((p) => (
                  <li key={p.id} className="py-3">
                    <p className="font-semibold wrap-anywhere">{p.what}</p>
                    <p className="text-sm text-muted">
                      Reported {shortDay(p.reported_at.slice(0, 10))}
                    </p>
                  </li>
                ))}
              </Lines>
            )}
            <FormDialog
              size="sm"
              className="self-start"
              trigger={
                <>
                  <Wrench aria-hidden="true" />
                  Report a problem
                </>
              }
              title={`A problem in room ${room.number}`}
              description="It appears on the page Repairs."
              action={reportProblem}
              submit="Report"
            >
              <ProblemFields rooms={[]} room={id} />
            </FormDialog>
          </div>
        </Panel>
      </div>
    </>
  );
}
