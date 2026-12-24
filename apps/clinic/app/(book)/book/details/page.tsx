import { ActionForm, FormField, SubmitButton } from "@corex/product/components/action-form";
import { longDay, money, todayIso } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BookFooter, BookPage } from "@/components/book-page";
import { clock, dayFrom } from "@/lib/booking";
import { dateOf, timeOf } from "@/lib/clinic";
import { demoInstance } from "@/lib/demo";
import { getTimes, getWelcome } from "@/lib/online";
import { book } from "../actions";

export const metadata: Metadata = { title: "Your details" };

type Props = { searchParams: Promise<{ service?: string; doctor?: string; at?: string }> };

/** Step 3: who comes, and the deposit that holds the time. */
export default async function BookDetails({ searchParams }: Props) {
  const [center, params] = await Promise.all([getWelcome(), searchParams]);
  const service = center.services.find((s) => s.id === params.service);
  if (!center.open || !service) redirect("/book");
  const doctor = center.doctors.find((d) => d.id === params.doctor);
  const typed = params.at && !Number.isNaN(Date.parse(params.at)) ? params.at : null;
  const at = typed && dayFrom(dateOf(typed, center.timezone)) ? typed : null;
  const other = `/book/time?${new URLSearchParams({
    service: service.id,
    ...(doctor ? { doctor: doctor.id } : {}),
    ...(at ? { day: dateOf(at, center.timezone) } : {}),
  })}`;
  if (!at) redirect(other);
  const { times } = await getTimes(doctor?.id ?? null, dateOf(at, center.timezone));
  const free = times.some((t) => t.free && Date.parse(t.at) === Date.parse(at));
  const back = { href: other, label: "Back to the times" };
  if (!free)
    return (
      <BookPage center={center} step={2} back={back} title="This time is gone">
        <Alert tone="warning">Somebody just took this time. Please choose another one.</Alert>
        <Link className={buttonVariants({ variant: "accent", size: "lg" })} href={other}>
          Choose another time
        </Link>
      </BookPage>
    );
  const { deposit } = center;
  return (
    <BookPage center={center} step={3} back={back} title="Your details">
      <div className="flex items-start justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3">
        <div className="min-w-0">
          <p className="font-semibold">
            {longDay(dateOf(at, center.timezone))},{" "}
            <span className="whitespace-nowrap">{clock(timeOf(at, center.timezone))}</span>
          </p>
          <p className="text-[15px] text-ink-soft">
            {service.name}
            {doctor ? `, ${doctor.name}` : ""}
          </p>
        </div>
        <Link
          href={other}
          className="-my-2 inline-flex min-h-11 min-w-11 items-center justify-end font-semibold text-primary underline"
        >
          Change
        </Link>
      </div>
      <ActionForm
        action={book}
        resetOnSuccess={false}
        aria-label="Your details"
        className="flex-1 gap-5"
      >
        <input type="hidden" name="service" value={service.id} />
        <input type="hidden" name="doctor" value={doctor?.id ?? ""} />
        <input type="hidden" name="at" value={at} />
        <FormField name="full_name" label="Full name" required>
          <Input autoComplete="name" className="min-h-13" maxLength={120} />
        </FormField>
        <FormField
          name="phone"
          label="Phone or WhatsApp"
          required
          hint={
            demoInstance()
              ? "This is a demo: other visitors can see the name you type. Your number and date of birth are not kept."
              : undefined
          }
        >
          <Input type="tel" autoComplete="tel" className="min-h-13" maxLength={30} />
        </FormField>
        <FormField
          name="date_of_birth"
          label="Date of birth"
          hint="You can leave this empty if you do not know it."
        >
          <Input
            type="date"
            autoComplete="bday"
            className="min-h-13"
            max={todayIso(center.timezone)}
          />
        </FormField>
        {deposit ? (
          <section
            aria-labelledby="deposit-title"
            className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id="deposit-title" className="font-display text-lg font-bold">
                Deposit to hold your time
              </h2>
              <p className="font-display text-xl font-extrabold whitespace-nowrap">
                {money(deposit.amount_minor, deposit.currency)}
              </p>
            </div>
            <p className="text-ink-soft">
              Send it to <strong className="text-ink">{deposit.pay_to}</strong> by mobile money,
              then type the reference. It comes off your bill.
            </p>
            {demoInstance() ? (
              <p className="text-[15px] text-ink-soft">
                In this demo, send nothing: type any reference.
              </p>
            ) : null}
            <FormField name="reference" label="Payment reference" required>
              <Input autoComplete="off" className="min-h-13" maxLength={60} />
            </FormField>
          </section>
        ) : null}
        <p className="text-[15px] text-ink-soft">
          Only the center&apos;s staff can see what you write here.
        </p>
        <BookFooter>
          <SubmitButton variant="accent" size="lg" pendingLabel="Sending...">
            Send my booking
          </SubmitButton>
        </BookFooter>
      </ActionForm>
    </BookPage>
  );
}
