import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { BookPage, CallUs } from "@/components/book-page";
import { getWelcome, linkWorks } from "@/lib/online";
import { openLink } from "../../actions";

export const metadata: Metadata = { title: "Open your booking" };

/**
 * The link the front desk sent. Looking at the page does not use it up, because WhatsApp opens
 * every link for its preview; the button does (HOT-18).
 */
export default async function OpenBooking({ params }: { params: Promise<{ code: string }> }) {
  const [hotel, { code }] = await Promise.all([getWelcome(), params]);
  const works = await linkWorks(code);
  return (
    <BookPage
      hotel={hotel.org_name}
      title={works ? "Your booking" : "This link is over"}
      lead={works ? `${hotel.org_name} sent you this link.` : undefined}
    >
      {works ? (
        <ActionForm action={openLink} aria-label="Open your booking">
          <input type="hidden" name="code" value={code} />
          <p className="text-ink-soft">
            It works once. After that, only this phone opens your booking.
          </p>
          <SubmitButton variant="accent" size="lg" pendingLabel="Opening...">
            Open my booking on this phone
          </SubmitButton>
        </ActionForm>
      ) : (
        <CallUs phone={hotel.phone}>
          It was already used, or it is older than seven days. Ask us for a new one.
        </CallUs>
      )}
    </BookPage>
  );
}
