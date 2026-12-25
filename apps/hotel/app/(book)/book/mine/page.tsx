import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { CalendarPlus, MapPin, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { BookPage } from "@/components/book-page";
import { SentIn } from "@/components/sent-in";
import { demoInstance } from "@/lib/demo";
import { fullDay, shortDay } from "@/lib/days";
import { getMine, getWelcome, type MyBooking, type Welcome } from "@/lib/online";
import { cancelMine, forgetPhone, sendDeposit } from "../actions";

export const metadata: Metadata = { title: "Your booking" };

const open = (b: MyBooking) => b.status === "booked" || b.status === "in";

function badge(b: MyBooking) {
  if (b.status === "cancelled" || b.status === "no_show")
    return <Badge variant="danger">Cancelled</Badge>;
  if (b.status === "out") return <Badge variant="neutral">Past stay</Badge>;
  if (b.status === "in") return <Badge variant="info">You are here</Badge>;
  if (b.to_check_minor > 0) return <Badge variant="warning">Checking the deposit</Badge>;
  if (b.hold_until) return <Badge variant="warning">Waits for the deposit</Badge>;
  return <Badge variant="brand">Booked</Badge>;
}

/** The bookings of this phone: what the guest needs, and no room number (HOT-11). */
export default async function MyBookings({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const [hotel, mine, params] = await Promise.all([getWelcome(), getMine(), searchParams]);
  if (mine.length === 0) redirect("/book");
  const fresh = mine.find((b) => b.id === params.new && b.status === "booked");
  const list = fresh ? [fresh, ...mine.filter((b) => b !== fresh)] : mine;
  const checking = mine.some((b) => b.to_check_minor > 0 && open(b));
  return (
    <BookPage
      hotel={hotel.org_name}
      back={fresh ? undefined : { href: "/book", label: "Back to booking" }}
      title={
        fresh
          ? `Booked, ${fresh.name.split(" ")[0]}`
          : mine.length === 1
            ? "Your booking"
            : "Your bookings"
      }
      lead={
        checking
          ? "Your room is kept. We look for your deposit, and you see here when we found it."
          : fresh && !fresh.hold_until
            ? "Your room is kept. We are happy to see you."
            : undefined
      }
    >
      {checking ? <AutoRefresh seconds={30} /> : null}
      {list.map((b) => (
        <Card key={b.id} booking={b} hotel={hotel} />
      ))}
      {hotel.note && mine.some(open) ? (
        <section
          aria-labelledby="note"
          className="flex flex-col gap-1 rounded-xl border border-border bg-background p-5"
        >
          <h2 id="note" className="font-display text-lg font-bold">
            Good to know
          </h2>
          <p className="whitespace-pre-line text-ink-soft">{hotel.note}</p>
        </section>
      ) : null}
      <div className="flex flex-col gap-3">
        {/* The demo opens no phone: a made-up number can be somebody's real one. */}
        {hotel.phone && !demoInstance() ? (
          <a
            href={`tel:${hotel.phone.replace(/[^\d+]/g, "")}`}
            className={buttonVariants({ variant: "secondary", size: "lg" })}
          >
            <Phone aria-hidden="true" />
            Call us
          </a>
        ) : null}
        {hotel.address ? (
          <a
            className={buttonVariants({ variant: "secondary", size: "lg" })}
            href={`https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: `${hotel.org_name}, ${hotel.address}` })}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MapPin aria-hidden="true" />
            Show the way<span className="sr-only"> (opens a new tab)</span>
          </a>
        ) : null}
        {hotel.open ? (
          <Link href="/book" className={buttonVariants({ variant: "secondary", size: "lg" })}>
            Book another room
          </Link>
        ) : null}
      </div>
      <div className="border-t border-border py-4">
        <ConfirmAction
          action={forgetPhone}
          fields={{}}
          triggerLabel="Not your phone? Remove from this phone"
          title="Remove from this phone?"
          description="The bookings stay, but this phone no longer shows them. Ask the hotel for a link to open them again."
          confirmLabel="Remove"
          variant="primary"
          triggerVariant="ghost"
        />
      </div>
    </BookPage>
  );
}

function Card({ booking: b, hotel }: { booking: MyBooking; hotel: Welcome }) {
  const cur = (minor: number) => money(minor, b.currency);
  const lines: [string, React.ReactNode][] = [
    [b.rooms === 1 ? "Room" : "Rooms", b.rooms === 1 ? b.types : `${b.rooms}, ${b.types}`],
    ["Arrive", `${shortDay(b.from)}, from ${hotel.check_in_from.slice(0, 5)}`],
    ...(b.day_use
      ? []
      : ([["Leave", `${shortDay(b.until)}, until ${hotel.check_out_until.slice(0, 5)}`]] as [
          string,
          React.ReactNode,
        ][])),
  ];
  if (open(b)) lines.push(["Price", cur(b.total_minor)]);
  if (b.to_check_minor > 0) lines.push(["Deposit sent", cur(b.to_check_minor)]);
  if (b.paid_minor > 0) lines.push(["Paid", cur(b.paid_minor)]);
  if (open(b))
    lines.push([
      b.status === "in" ? "Still to pay" : "To pay when you come",
      cur(Math.max(b.to_pay_minor - b.to_check_minor, 0)),
    ]);
  const until = b.hold_until
    ? new Intl.DateTimeFormat("en-GB", {
        weekday: "long",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: hotel.timezone,
      }).format(new Date(b.hold_until))
    : null;
  return (
    <section
      aria-labelledby={`b-${b.id}`}
      className="flex flex-col gap-4 rounded-xl border border-border bg-background p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 id={`b-${b.id}`} className="flex flex-col">
          <span className="text-sm text-ink-soft">Your booking number</span>
          <span className="font-display text-2xl font-extrabold">{b.number}</span>
        </h2>
        {badge(b)}
      </div>
      <dl className="divide-y divide-border">
        {lines.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="text-right font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {b.status === "booked" && until && b.to_check_minor === 0 && b.pay_to ? (
        <Deposit booking={b} payTo={b.pay_to} until={until} />
      ) : null}
      {b.back_minor > 0 ? (
        <Alert tone="info">
          You get {cur(b.back_minor)} back. {hotel.phone ? `Call ${hotel.phone}` : "Ask us"} to say
          where it should go.
        </Alert>
      ) : null}
      {b.status === "booked" ? (
        <div className="flex flex-col gap-2">
          <a
            href={`/book/calendar/${b.id}`}
            className={buttonVariants({ variant: "primary", size: "lg" })}
          >
            <CalendarPlus aria-hidden="true" />
            Put it in my calendar
          </a>
          <p className="text-[15px] text-ink-soft">
            {b.paid_minor === 0 && b.to_check_minor === 0
              ? "If you cannot come, please cancel here, so that somebody else can have the room."
              : b.free_now
                ? `Free to cancel until ${fullDay(b.free_until)}. After that the deposit is kept.`
                : "The deposit is kept if you cancel now."}
          </p>
          <ConfirmAction
            action={cancelMine}
            fields={{ booking: b.id }}
            triggerLabel={
              <>
                Cancel this booking<span className="sr-only"> {b.number}</span>
              </>
            }
            triggerSize="md"
            title="Cancel this booking?"
            description={
              b.paid_minor === 0 && b.to_check_minor === 0
                ? "The room is free for others at once."
                : b.free_now
                  ? "The room is free for others at once. You get your deposit back."
                  : `The room is free for others at once. The hotel keeps the first night, ${cur(b.deposit_minor)}.`
            }
            confirmLabel="Cancel my booking"
          />
        </div>
      ) : null}
    </section>
  );
}

/** Until the money is on its way: how much, where to, and by when. */
function Deposit({
  booking: b,
  payTo,
  until,
}: {
  booking: MyBooking;
  payTo: string;
  until: string;
}) {
  const amount = money(b.deposit_minor, b.currency);
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-warning-subtle p-4">
      {b.not_found ? (
        <p className="font-semibold">
          We could not find your money. Look at the money message and type the number again.
        </p>
      ) : null}
      <p>
        Send <strong>{amount}</strong> to <strong>{payTo}</strong> until <strong>{until}</strong>.
        After that the room is free for others.
      </p>
      <ActionForm action={sendDeposit} aria-label="Deposit" className="gap-3">
        <input type="hidden" name="booking" value={b.id} />
        <FormField name="reference" label="Number in the money message" required>
          <Input autoComplete="off" maxLength={60} />
        </FormField>
        <SentIn
          usual={b.currency}
          usd={amount}
          lrd={b.deposit_lrd ? money(b.deposit_lrd, "LRD") : null}
        />
        <SubmitButton className="self-start" pendingLabel="Sending...">
          I sent the money
        </SubmitButton>
      </ActionForm>
    </div>
  );
}
