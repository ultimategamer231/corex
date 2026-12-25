import { buttonVariants } from "@corex/ui/components/button";
import { CalendarCheck } from "lucide-react";
import Link from "next/link";
import { BookPage, CallUs } from "@/components/book-page";
import { DayPicker } from "@/components/day-picker";
import { getMine, getWelcome } from "@/lib/online";
import { stayFrom, type StayParams } from "@/lib/stay";

/** Step 1: when, and how many people. */
export default async function BookDates({ searchParams }: { searchParams: Promise<StayParams> }) {
  const [hotel, mine, params] = await Promise.all([getWelcome(), getMine(), searchParams]);
  const own = mine.length ? (
    <Link
      href="/book/mine"
      className={buttonVariants({ variant: "secondary", className: "w-full justify-start" })}
    >
      <CalendarCheck aria-hidden="true" />
      {mine.length === 1 ? "Your booking" : `Your ${mine.length} bookings`}
    </Link>
  ) : null;
  if (!hotel.open)
    return (
      <BookPage hotel={hotel.org_name} title="Book a room">
        {own}
        <CallUs phone={hotel.phone}>You cannot book here at the moment.</CallUs>
      </BookPage>
    );
  const stay = stayFrom(params);
  return (
    <BookPage hotel={hotel.org_name} step={1} title="When do you come?">
      {own}
      <DayPicker
        today={hotel.today}
        lastDay={hotel.last_day}
        nights={hotel.nights}
        stay={stay && stay.from >= hotel.today && stay.from <= hotel.last_day ? stay : null}
      />
    </BookPage>
  );
}
