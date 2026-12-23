import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { QrCode } from "@corex/product/components/qr-code";
import { ShareLink } from "@/components/share-link";
import { appAddress } from "@corex/product/address";
import { getGuest, getWelcome } from "@/lib/guest";
import { inviteLine } from "@/lib/places";

export const metadata: Metadata = { title: "Bring a friend" };

export default async function InvitePage() {
  const [guest, welcome, address] = await Promise.all([getGuest(), getWelcome(), appAddress()]);
  const { options, orgName, currency, steps, referralItem } = welcome;
  if (!options.invitations) notFound();
  if (!guest) redirect("/me");
  const { words } = options;
  const link = `${address}/r/${guest.invite_code}`;
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-[25px] leading-tight font-extrabold tracking-tight">
          {referralItem ? `Bring a friend: ${referralItem} for you` : "Bring a friend"}
        </h1>
        <p className="text-[15px] text-ink-soft">
          {referralItem
            ? `Your friend gets a stamp card. After their first ${words.visit}, your treat is on your card.`
            : "Your friend gets a stamp card, and collects stamps like you."}
        </p>
      </div>
      <section
        aria-label="Your invitation"
        className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-background p-5"
      >
        <QrCode text={link} label="Your invitation as a QR code" className="size-44" />
        <p className="text-sm text-muted">Is your friend next to you? Let them scan this.</p>
      </section>
      <ShareLink
        link={link}
        text={`Join me at ${orgName}. ${inviteLine(steps, orgName, currency, words)}`}
      />
      {referralItem ? (
        <p className="text-sm text-muted">
          For friends who are new here. Up to five treats in 30 days.
        </p>
      ) : null}
    </>
  );
}
