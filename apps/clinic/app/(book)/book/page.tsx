import { money } from "@corex/product/format";
import { Button } from "@corex/ui/components/button";
import { Activity, Baby, Eye, Smile, Stethoscope } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BookFooter, BookPage, CallUs, EmergencyNote } from "@/components/book-page";
import { serviceKind } from "@/lib/booking";
import { getMine, getWelcome } from "@/lib/online";

export const metadata: Metadata = { title: "Book a visit" };

const ICONS = {
  baby: <Baby />,
  tooth: <Smile />,
  movement: <Activity />,
  eye: <Eye />,
  doctor: <Stethoscope />,
};

/** Step 1: what somebody needs, in words patients use. */
export default async function BookStart({
  searchParams,
}: {
  searchParams: Promise<{ service?: string }>;
}) {
  const [center, mine, { service }] = await Promise.all([getWelcome(), getMine(), searchParams]);
  const chosen = center.services.find((s) => s.id === service) ?? center.services[0];
  const coming = mine.filter((b) => b.can_change).length;
  const own = coming ? (
    <Link
      href="/book/mine"
      className="flex min-h-13 items-center justify-between gap-3 rounded-xl border border-primary bg-tint px-4 font-semibold text-primary-dark"
    >
      {coming === 1 ? "You have a booking" : `You have ${coming} bookings`}
      <span className="underline">See it</span>
    </Link>
  ) : null;
  if (!center.open)
    return (
      <BookPage center={center} title="Online booking is closed">
        {own}
        <CallUs phone={center.phone}>You cannot book on this page right now.</CallUs>
        <EmergencyNote phone={center.phone} />
      </BookPage>
    );
  return (
    <BookPage
      center={center}
      step={1}
      title="What do you need?"
      lead="Book a visit in about a minute."
    >
      {own}
      <form action="/book/time" className="flex flex-1 flex-col gap-5">
        <fieldset className="flex flex-col gap-3">
          <legend className="sr-only">What do you need?</legend>
          {center.services.map((s) => (
            <label
              key={s.id}
              className="flex min-h-[72px] cursor-pointer items-center gap-3.5 rounded-xl border border-border bg-background px-4 py-3 transition-colors duration-150 has-checked:border-primary has-checked:bg-tint has-checked:ring-1 has-checked:ring-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
            >
              <input
                type="radio"
                name="service"
                value={s.id}
                defaultChecked={s.id === chosen?.id}
                className="sr-only scroll-mb-32"
              />
              <span
                aria-hidden="true"
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg bg-tint text-primary [&_svg]:size-[22px]"
              >
                {ICONS[serviceKind(`${s.name} ${s.hint ?? ""}`)]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-[17px] font-bold">{s.name}</span>
                {s.hint ? <span className="block text-[15px] text-ink-soft">{s.hint}</span> : null}
              </span>
              <span className="font-display font-bold whitespace-nowrap">
                {money(s.price_minor, s.currency)}
              </span>
            </label>
          ))}
        </fieldset>
        <EmergencyNote phone={center.phone} />
        <BookFooter>
          <Button type="submit" variant="accent" size="lg">
            Choose a day
          </Button>
        </BookFooter>
      </form>
    </BookPage>
  );
}
