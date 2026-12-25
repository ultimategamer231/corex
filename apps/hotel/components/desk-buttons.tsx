import { buttonVariants } from "@corex/ui/components/button";
import { CalendarPlus, Footprints } from "lucide-react";
import Link from "next/link";

/** The two ways a guest gets a room. */
export function DeskButtons() {
  return (
    <>
      <Link href="/walk-in" className={buttonVariants({ variant: "secondary" })}>
        <Footprints aria-hidden="true" />
        Walk-in guest
      </Link>
      <Link href="/bookings/new" className={buttonVariants({ variant: "accent" })}>
        <CalendarPlus aria-hidden="true" />
        New booking
      </Link>
    </>
  );
}
