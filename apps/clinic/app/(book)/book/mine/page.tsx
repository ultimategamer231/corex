import { ActionForm, FormField, SubmitButton } from "@corex/product/components/action-form";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Check, Clock, MapPin, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import { BookPage, PhoneLink } from "@/components/book-page";
import { bookingNo, dayAndTime } from "@/lib/booking";
import { appointmentStatus } from "@/lib/clinic";
import { getMine, getWelcome, type OnlineBooking, type OnlineWelcome } from "@/lib/online";
import { cancelBooking, forgetPhone, sendReference } from "../actions";

export const metadata: Metadata = { title: "My bookings" };

type Props = { searchParams: Promise<{ new?: string; moved?: string }> };

/** The bookings made on this phone, and nothing else about the person. */
export default async function MyBookings({ searchParams }: Props) {
  const [center, mine, params] = await Promise.all([getWelcome(), getMine(), searchParams]);
  if (mine.length === 0) redirect("/book");
  const fresh = mine.find((b) => String(b.number) === params.new && b.status === "booked");
  const list = fresh ? [fresh, ...mine.filter((b) => b !== fresh)] : mine;
  const coming = mine.filter((b) => b.can_change);
  const checking = mine.some((b) => b.deposit?.status === "waiting");
  return (
    <BookPage
      center={center}
      back={fresh ? undefined : { href: "/book", label: "Back to booking" }}
      title={
        fresh ? (
          <span className="flex flex-col items-center gap-4 text-center">
            <span
              aria-hidden="true"
              className="inline-flex size-16 items-center justify-center rounded-full bg-primary text-white"
            >
              <Check className="size-8" />
            </span>
            Your booking is in, {fresh.name.split(" ")[0]}
          </span>
        ) : mine.length === 1 ? (
          "Your booking"
        ) : (
          "Your bookings"
        )
      }
    >
      {params.moved && coming.length ? (
        <Alert tone="success">Your booking is moved. This is the new time.</Alert>
      ) : null}
      {checking ? (
        <>
          <AutoRefresh seconds={30} />
          <p className={fresh ? "-mt-2 text-center text-ink-soft" : "text-ink-soft"}>
            Your time is held while we check your deposit. You can see here when it is done.
          </p>
        </>
      ) : null}
      {list.map((b) => (
        <BookingCard key={b.id} booking={b} center={center} />
      ))}
      {coming.length && center.bring_note ? (
        <section
          aria-labelledby="bring"
          className="flex flex-col gap-1 rounded-xl border border-border bg-background p-5"
        >
          <h2 id="bring" className="font-display text-lg font-bold">
            Please bring
          </h2>
          <p className="whitespace-pre-line text-ink-soft">{center.bring_note}</p>
        </section>
      ) : null}
      <div className="flex flex-col gap-3">
        {center.address ? (
          <a
            className={buttonVariants({ variant: "primary", size: "lg" })}
            href={`https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: `${center.org_name}, ${center.address}` })}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MapPin aria-hidden="true" />
            Get directions<span className="sr-only"> (opens a new tab)</span>
          </a>
        ) : null}
        {center.open ? (
          <Link className={buttonVariants({ variant: "secondary", size: "lg" })} href="/book">
            Book another visit
          </Link>
        ) : null}
      </div>
      {center.phone ? (
        <p className="text-ink-soft">
          Questions? Call <PhoneLink phone={center.phone} className="text-primary" />
        </p>
      ) : null}
      <div className="border-t border-border pt-4">
        <ConfirmAction
          action={forgetPhone}
          fields={{}}
          triggerLabel="Not your phone? Remove from this phone"
          title="Remove from this phone?"
          description="The bookings stay, but this phone no longer shows them. To change one after that, call the center."
          confirmLabel="Remove"
          variant="primary"
          triggerVariant="ghost"
        />
      </div>
    </BookPage>
  );
}

function BookingCard({ booking: b, center }: { booking: OnlineBooking; center: OnlineWelcome }) {
  const status = appointmentStatus(b.status);
  return (
    <section
      aria-labelledby={`booking-${b.id}`}
      className="flex flex-col gap-4 rounded-xl border border-border bg-background p-5"
    >
      <div className="flex flex-col divide-y divide-border">
        <div className="flex items-start justify-between gap-3 pb-4">
          <div className="min-w-0">
            <h2 id={`booking-${b.id}`} className="font-display text-lg font-bold">
              {dayAndTime(b.starts_at, center.timezone)}
            </h2>
            <p className="text-ink-soft">
              {b.service}
              {b.doctor ? `, ${b.doctor}` : ""}
            </p>
            <p className="text-ink-soft">For {b.name}</p>
          </div>
          {b.status === "booked" ? null : <Badge variant={status.variant}>{status.label}</Badge>}
        </div>
        {b.deposit ? <Deposit booking={b} deposit={b.deposit} phone={center.phone} /> : null}
        <div className="flex items-center justify-between gap-3 pt-4">
          <div>
            <p className="font-semibold">Booking number</p>
            <p className="text-[15px] text-ink-soft">Show this at reception</p>
          </div>
          <p className="font-display text-2xl font-extrabold">{bookingNo(b.number)}</p>
        </div>
      </div>
      {b.can_change ? (
        <div className="flex flex-wrap gap-2">
          {center.open ? (
            <Link
              className={buttonVariants({ variant: "secondary" })}
              href={`/book/time?move=${b.id}`}
            >
              Change the time
            </Link>
          ) : null}
          <ConfirmAction
            action={cancelBooking}
            fields={{ booking: b.id }}
            triggerLabel="Cancel this booking"
            triggerSize="md"
            title="Cancel this booking?"
            description={`${dayAndTime(b.starts_at, center.timezone)}. Somebody else can take the time after that.`}
            confirmLabel="Cancel my booking"
          />
        </div>
      ) : null}
    </section>
  );
}

function Deposit({
  booking,
  deposit: d,
  phone,
}: {
  booking: OnlineBooking;
  deposit: NonNullable<OnlineBooking["deposit"]>;
  phone: string | null;
}) {
  const cancelled = ["cancelled", "no_show"].includes(booking.status);
  return (
    <div className="flex flex-col gap-3 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">Deposit {money(d.amount_minor, d.currency)}</p>
          <p className="text-[15px] break-words text-ink-soft">{d.reference}</p>
        </div>
        {d.returned ? (
          <Badge variant="neutral">Given back</Badge>
        ) : d.status === "confirmed" ? (
          <Badge variant="brand">
            <Check aria-hidden="true" className="size-3.5" />
            Received
          </Badge>
        ) : d.status === "not_found" ? (
          <Badge variant="danger">
            <X aria-hidden="true" className="size-3.5" />
            Not found
          </Badge>
        ) : (
          <Badge variant="warning">
            <Clock aria-hidden="true" className="size-3.5" />
            Checking
          </Badge>
        )}
      </div>
      {cancelled && d.status === "confirmed" && !d.returned ? (
        <p className="text-[15px] text-ink-soft">
          We still have your deposit. {phone ? `Call ${phone}` : "Call us"} to use it for another
          visit or to get it back.
        </p>
      ) : null}
      {d.status === "not_found" && booking.can_change ? (
        <ActionForm action={sendReference} aria-label="Send another reference" className="gap-3">
          <p className="text-[15px] text-ink-soft">
            We could not find a payment with this reference. Look at the message from your mobile
            money and type it again.
          </p>
          <input type="hidden" name="booking" value={booking.id} />
          <FormField name="reference" label="Payment reference" required>
            <Input autoComplete="off" maxLength={60} />
          </FormField>
          <div>
            <SubmitButton pendingLabel="Sending...">Send it again</SubmitButton>
          </div>
        </ActionForm>
      ) : null}
    </div>
  );
}
