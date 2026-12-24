import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type * as React from "react";
import { LeaveDevice, MessagesForm } from "@/components/guest-forms";
import { getGuest, getWelcome } from "@/lib/guest";

export const metadata: Metadata = { title: "Messages and my details" };

const month = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" });

export default async function GuestSettingsPage() {
  const [guest, welcome] = await Promise.all([getGuest(), getWelcome()]);
  if (!guest) redirect("/me");
  const staff = welcome.options.words.staff.toLowerCase();
  return (
    <>
      <h1 className="text-[25px] leading-tight font-extrabold tracking-tight">
        Messages and my details
      </h1>
      <Box title="Messages">
        <p className="text-[15px] text-ink-soft">
          {guest.consent
            ? `${welcome.orgName} may message you about your rewards.`
            : `${welcome.orgName} does not message you. Say yes to hear when a reward is ready.`}
        </p>
        <MessagesForm consent={guest.consent} />
      </Box>
      <Box title="My details">
        <dl className="flex flex-col gap-2 text-[15px]">
          <Row label="Name" value={guest.name} />
          <Row
            label="Birthday month"
            value={
              guest.birthday_month
                ? month.format(new Date(Date.UTC(2000, guest.birthday_month - 1, 1)))
                : "Not given"
            }
          />
          <Row label="Code" value={guest.code} />
        </dl>
        <p className="text-sm text-muted">
          Something wrong, or you want your details deleted? Ask a {staff}.
        </p>
      </Box>
      <Box title="This phone">
        <p className="text-[15px] text-ink-soft">
          The card opens on this phone without a password. Remove it if the phone is not yours.
        </p>
        <LeaveDevice staff={staff} />
      </Box>
    </>
  );
}

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-3 rounded-2xl border border-border bg-background p-4"
    >
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-semibold">{value}</dd>
    </div>
  );
}
