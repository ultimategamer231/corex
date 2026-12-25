"use client";

import { formatPhone } from "@corex/core/phone";
import { longDay, money } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { Stat } from "@corex/ui/components/stat";
import {
  Banknote,
  BedDouble,
  Check,
  Footprints,
  KeyRound,
  LogIn,
  LogOut,
  Plus,
  SprayCan,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { z } from "zod";
import { FormField } from "@/components/action-form";
import { Back, Facts, Lines } from "@/components/bits";
import { CalendarView } from "@/components/calendar-view";
import { FormDialog } from "@/components/form-dialog";
import { ReportButton } from "@/components/job-list";
import { RoomMark } from "@/components/room-look";
import { RoomView } from "@/components/room-view";
import { StateButton } from "@/components/state-button";
import { Cell, Head, HotelTable } from "@/components/table";
import { Arrivals, Leaving } from "@/components/today-lists";
import { arrivals, clockTime, leaving, LOOK_LABEL, roomLook } from "@/lib/board";
import { addDays, shortDay, stayWords } from "@/lib/days";
import { amountField, optionalText } from "@corex/product/fields";
import { nightsNow } from "@/lib/offline/state";
import type { CopyStay } from "@/lib/offline/types";
import { floorName } from "@/lib/rooms";
import { whole } from "@/lib/schemas";
import { Refused, useDesk, useWorkForm } from "./context";
import { WaitingToSend, WhatWorks } from "./side";
import {
  TWO,
  LINK,
  stayId,
  GONE,
  useCleaning,
  dueNow,
  findBill,
  BillTable,
  NotHere,
} from "./parts";

export function OfflineBoard({ query }: { query: URLSearchParams }) {
  const { desk, file, now } = useDesk();
  const { copy, today } = desk;
  return (
    <>
      <PageHeader
        title="Room board"
        description={`${longDay(today)}, ${clockTime(now, copy.timezone)}. From the internet at ${clockTime(file.copy.at, copy.timezone)}, with your own work since`}
        actions={
          <>
            <Link href="/walk-in" className={buttonVariants({ variant: "secondary" })}>
              <Footprints aria-hidden="true" />
              Walk-in guest
            </Link>
            <Link href="/bills" className={buttonVariants({ variant: "accent" })}>
              <Banknote aria-hidden="true" />
              Take a payment
            </Link>
          </>
        }
      />
      <RoomView
        board={desk.rooms}
        today={today}
        timezone={copy.timezone}
        now={now}
        params={{ show: query.get("show") ?? undefined, look: query.get("look") ?? undefined }}
      >
        <WaitingToSend />
        <Leaving
          rooms={leaving(desk.rooms, today)}
          timezone={copy.timezone}
          now={now}
          until={copy.rules.check_out_until.slice(0, 5)}
          due={dueNow(desk.bills)}
        />
        <Arrivals list={arrivals(desk.rooms)} today={today} />
        <WhatWorks />
      </RoomView>
    </>
  );
}

export function OfflineToday() {
  const { desk, now } = useDesk();
  const { copy, today, rooms } = desk;
  const coming = arrivals(rooms);
  const out = leaving(rooms, today);
  const dirty = rooms.filter((r) => !r.stay_id && !r.repair_id && r.state !== "clean").length;
  return (
    <>
      <PageHeader
        title="Front desk"
        description={`${longDay(today)}, ${clockTime(now, copy.timezone)}`}
        actions={
          <Link href="/walk-in" className={buttonVariants({ variant: "accent" })}>
            <Footprints aria-hidden="true" />
            Walk-in guest
          </Link>
        }
      />
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
          <Stat
            icon={<BedDouble />}
            label="Yours to give tonight"
            value={desk.kept.length}
            detail="Kept for this computer"
            href="/walk-in"
          />
          <Stat icon={<SprayCan />} label="To clean" value={dirty} href="/clean" />
          <Stat icon={<LogIn />} label="Still to arrive" value={coming.length} />
          <Stat icon={<LogOut />} label="Still to leave" value={out.length} />
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Leaving
            rooms={out}
            timezone={copy.timezone}
            now={now}
            until={copy.rules.check_out_until.slice(0, 5)}
            due={dueNow(desk.bills)}
          />
          <Arrivals list={coming} today={today} />
          <WaitingToSend />
        </div>
      </div>
    </>
  );
}

export function OfflineCalendar({ query }: { query: URLSearchParams }) {
  const { desk } = useDesk();
  const { copy, today } = desk;
  const wanted = query.get("day");
  const last = addDays(copy.day, 13);
  return (
    <>
      <PageHeader title="Calendar" description="These two weeks are on this computer, to look at" />
      <CalendarView
        offline
        rooms={copy.rooms}
        types={copy.types}
        nights={nightsNow(desk)}
        today={today}
        start={copy.day}
        length={14}
        day={wanted && wanted >= copy.day && wanted <= last ? wanted : today}
        week={copy.day}
        params={{ type: query.get("type") ?? undefined }}
      />
    </>
  );
}

/** Guests who are here or come now, with what they still have to pay. */
export function OfflineBills() {
  const { desk } = useDesk();
  const { stays, bills, copy, today } = desk;
  const number = (s: CopyStay) => copy.rooms.find((r) => r.id === s.room)?.number ?? "";
  const list = [...new Set(stays.map((s) => s.booking))]
    .map((booking) => ({
      booking,
      bill: bills.get(booking),
      stays: stays.filter((s) => s.booking === booking),
    }))
    .sort((a, b) => (a.stays[0]?.guest ?? "").localeCompare(b.stays[0]?.guest ?? ""));
  return (
    <>
      <PageHeader title="Guests and bills" description="Guests who are here, or come now" />
      <HotelTable label="Guests and bills">
        <Head columns={["Guest", "Room", { label: "Left to pay", right: true }]} />
        <tbody>
          {list.map(({ booking, bill, stays: s }) => (
            <tr key={booking}>
              <Cell className="min-w-36">
                <Link href={`/bookings/${booking}`} className={LINK}>
                  {s[0]?.guest}
                </Link>
              </Cell>
              <Cell>
                {s.map(number).join(", ")}
                <span className="block text-sm text-ink-soft">
                  {s.some((x) => x.status === "in")
                    ? "Here now"
                    : (s[0]?.from ?? "") > today
                      ? "Tomorrow"
                      : "Arrives today"}
                </span>
              </Cell>
              <Cell right className="font-semibold">
                {bill ? money(Math.max(0, bill.balance), bill.currency) : "-"}
              </Cell>
            </tr>
          ))}
        </tbody>
      </HotelTable>
    </>
  );
}

export function OfflineStay({ booking, saved }: { booking: string; saved: string | null }) {
  const { desk } = useDesk();
  const { copy, today } = desk;
  const bill = findBill(desk.bills, booking);
  const stays = desk.stays.filter((s) => s.booking === (bill?.booking ?? booking));
  const [first] = stays;
  const addExtra = useWorkForm(
    z.object({
      extra: z.uuid().or(z.literal("")),
      count: whole("how many", 1, 999),
      what: optionalText,
      amount: z.string().optional(),
    }),
    (d, now) => {
      const mine = now?.stays.find((s) => s.booking === bill?.booking);
      if (!mine || !now) throw new Refused(GONE);
      const known = now.copy.extras.find((x) => x.id === d.extra);
      const base = { booking: mine.booking, stay: stayId(mine), count: d.count };
      if (known)
        return [
          {
            kind: "extra",
            data: {
              ...base,
              extra: known.id,
              what: null,
              amount: null,
              told: known.price * d.count,
            },
          },
        ];
      if (!d.what) throw new Refused("Enter what it is", "what");
      const amount = amountField("Enter the amount").safeParse(d.amount ?? "");
      if (!amount.success) throw new Refused("Enter the amount", "amount");
      return [
        {
          kind: "extra",
          data: {
            ...base,
            extra: null,
            what: d.what,
            amount: amount.data,
            told: amount.data * d.count,
          },
        },
      ];
    },
    "It is on the bill.",
  );
  const [extra, setExtra] = useState(copy.extras[0]?.id ?? "");
  if (!first || !bill) return <NotHere />;
  const here = stays.some((s) => s.status === "in");
  const comes = !here && first.from <= today;
  return (
    <>
      <Back href="/bills">Guests and bills</Back>
      <PageHeader
        title={first.guest}
        description={`${first.local ? "Walk-in guest" : `Booking ${first.number}`}, ${stayWords(first.from, first.until, first.day_use)}`}
        actions={
          comes ? (
            <Link
              href={`/check-in/${first.booking}`}
              className={buttonVariants({ variant: "accent" })}
            >
              <KeyRound aria-hidden="true" />
              Check in
            </Link>
          ) : undefined
        }
      />
      {saved ? (
        <Alert tone="success" className="mb-6 w-full">
          {saved === "in" ? `${first.guest} is checked in.` : "Kept on this computer."}
        </Alert>
      ) : null}
      <div className={TWO}>
        <Panel id="bill" title="Bill">
          <div className="flex flex-col gap-4">
            <BillTable bill={bill} />
            {bill.coming > 0 ? (
              <p className="text-[15px] text-ink-soft">
                Nights to come: {money(bill.coming, bill.currency)}
              </p>
            ) : null}
            {first.company ? (
              <p className="text-[15px] text-ink-soft">
                {first.company.name} pays {first.company.room ? "the room" : "a part"}. What it pays
                is not on this bill.
              </p>
            ) : null}
          </div>
        </Panel>
        <div className="flex min-w-0 flex-col gap-6">
          <Panel id="rooms" title={stays.length === 1 ? "Room" : "Rooms"}>
            <div className="flex flex-col gap-4">
              <Lines>
                {stays.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 py-3">
                    <span>
                      <span className="block font-semibold">
                        Room {copy.rooms.find((r) => r.id === s.room)?.number}
                      </span>
                      <span className="block text-sm text-ink-soft">
                        {s.status === "in"
                          ? `Until ${shortDay(s.until)}`
                          : `From ${shortDay(s.from)}`}
                      </span>
                    </span>
                    {s.status === "in" ? (
                      <Link
                        href={`/check-out/${s.id}`}
                        className={buttonVariants({ variant: "secondary", size: "sm" })}
                      >
                        Check out<span className="sr-only"> {s.guest}</span>
                      </Link>
                    ) : null}
                  </li>
                ))}
              </Lines>
              {first.phone ? <p className="text-[15px]">{formatPhone(first.phone)}</p> : null}
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/bills/${bill.id}/pay`}
                  className={buttonVariants({ variant: "primary" })}
                >
                  <Banknote aria-hidden="true" />
                  Take a payment
                </Link>
                <FormDialog
                  trigger={
                    <>
                      <Plus aria-hidden="true" />
                      Add an extra
                    </>
                  }
                  title="Add an extra"
                  description={`It goes on the bill of ${first.guest}.`}
                  action={addExtra}
                  submit="Put it on the bill"
                >
                  <FormField name="extra" label="What">
                    <Select value={extra} onChange={(e) => setExtra(e.target.value)}>
                      {copy.extras.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}, {money(x.price, copy.currency)}
                        </option>
                      ))}
                      <option value="">Something else</option>
                    </Select>
                  </FormField>
                  {extra === "" ? (
                    <>
                      <FormField name="what" label="What is it?" required>
                        <Input maxLength={100} autoComplete="off" />
                      </FormField>
                      <FormField name="amount" label="Price for one" required>
                        <Input inputMode="decimal" autoComplete="off" />
                      </FormField>
                    </>
                  ) : null}
                  <FormField name="count" label="How many" required>
                    <Input type="number" min={1} max={999} defaultValue={1} inputMode="numeric" />
                  </FormField>
                </FormDialog>
              </div>
            </div>
          </Panel>
          <WaitingToSend />
        </div>
      </div>
    </>
  );
}

export function OfflineRoom({ id }: { id: string }) {
  const { desk } = useDesk();
  const { setState, report } = useCleaning();
  const room = desk.rooms.find((r) => r.id === id);
  if (!room) return <NotHere />;
  const look = roomLook(room, desk.today);
  const mine = desk.kept.some((r) => r.id === id);
  return (
    <>
      <Back href="/rooms">Room board</Back>
      <PageHeader
        title={`Room ${room.number}`}
        description={`${room.type_name}, ${floorName(room.floor).toLowerCase()}`}
        actions={<ReportButton rooms={[room]} report={report} />}
      />
      <Panel id="now" title="Now" className="max-w-2xl">
        <div className="flex flex-col gap-4">
          <p className="flex items-center gap-3 text-lg font-bold">
            <RoomMark look={look} className="size-9 [&_svg]:size-5" />
            {LOOK_LABEL[look]}
          </p>
          <Facts
            rows={[
              ...(room.stay_guest ? ([["Guest", room.stay_guest]] as [string, string][]) : []),
              [
                "Tonight",
                room.next_guest ??
                  (room.stay_id ? "Taken" : mine ? "Kept for this computer" : "Needs the internet"),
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
            {room.next_booking && !room.stay_id ? (
              <Link
                href={`/check-in/${room.next_booking}`}
                className={buttonVariants({ variant: "primary" })}
              >
                <LogIn aria-hidden="true" />
                Check in {room.next_guest}
              </Link>
            ) : null}
            {mine && room.state === "clean" ? (
              <Link href={`/walk-in?room=${id}`} className={buttonVariants({ variant: "accent" })}>
                <Footprints aria-hidden="true" />
                Walk-in guest
              </Link>
            ) : null}
            {!room.stay_id && !room.repair_id ? (
              <StateButton
                action={setState}
                room={id}
                state={room.state === "clean" ? "dirty" : "clean"}
              >
                {room.state === "clean" ? (
                  <>
                    <SprayCan aria-hidden="true" />
                    Clean it again
                  </>
                ) : (
                  <>
                    <Check aria-hidden="true" />
                    It is clean
                  </>
                )}
              </StateButton>
            ) : null}
          </div>
        </div>
      </Panel>
    </>
  );
}
