import { buttonVariants } from "@corex/ui/components/button";
import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { RateForm } from "@/components/rate-form";
import { firstName } from "@/lib/card";
import { getGuest, getWelcome } from "@/lib/guest";

export const metadata: Metadata = { title: "Rate your visit" };

export default async function RatePage() {
  const [guest, { orgName, options }] = await Promise.all([getGuest(), getWelcome()]);
  if (!options.ratings) notFound();
  if (!guest) redirect("/me");
  const { words } = options;
  const came = guest.visits > 0;
  const today = guest.last_visit === guest.today;
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-[25px] leading-tight font-extrabold tracking-tight">
          {today
            ? `How was today, ${firstName(guest.name)}?`
            : came
              ? `How was your last ${words.visit}?`
              : `Rate your ${words.visit}`}
        </h1>
        <p className="text-[15px] text-ink-soft">
          {!came
            ? `You can rate after your first ${words.visit}.`
            : guest.rated_today
              ? "Thank you, we have your rating. Send another to replace it."
              : "Your rating goes straight to the owner."}
        </p>
      </div>
      {came ? <RateForm orgName={orgName} /> : null}
      {/* The same for every rating: only asking happy guests is not allowed (LOY-10). */}
      {came && options.google_review_url ? (
        <section
          aria-labelledby="google"
          className="flex flex-col gap-3 rounded-2xl border border-border bg-background p-4"
        >
          <h2 id="google" className="text-lg font-bold">
            Help other people choose
          </h2>
          <p className="text-[15px] text-ink-soft">
            Post a review on Google, whatever your rating. It has no effect on your stamps.
          </p>
          <a
            href={options.google_review_url}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: "secondary" })}
          >
            <ExternalLink aria-hidden="true" />
            Review us on Google
          </a>
        </section>
      ) : null}
    </>
  );
}
