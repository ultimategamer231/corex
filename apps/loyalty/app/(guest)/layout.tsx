import { DEMO_TOURS } from "@corex/core/demo-tours";
import { GuestDemoBar } from "@corex/product/components/demo-bar";
import { type PhonePlace, PhoneShell } from "@corex/product/components/phone-shell";
import { quoteUrl } from "@corex/product/demo";
import { requireNotClosed } from "@corex/product/subscription";
import { ScrollText, Stamp, Star, UserPlus, Utensils } from "lucide-react";
import type { Metadata } from "next";
import type * as React from "react";
import { enterDemo } from "@/app/(auth)/actions";
import { demoInstance } from "@/lib/demo";
import { framed } from "@/lib/framed";
import { getGuest, getGuestMenu, getWelcome } from "@/lib/guest";
import { servesFood } from "@/lib/menu";

export async function generateMetadata(): Promise<Metadata> {
  const { orgName } = await getWelcome();
  return {
    title: { default: orgName, template: `%s | ${orgName}` },
    description: `Your stamp card at ${orgName}.`,
    manifest: "/card.webmanifest",
  };
}

export default async function GuestLayout({ children }: { children: React.ReactNode }) {
  await requireNotClosed();
  const [{ orgName, options }, guest, menu] = await Promise.all([
    getWelcome(),
    getGuest(),
    getGuestMenu(),
  ]);
  const places: PhonePlace[] = [
    { href: "/me", label: "My card", icon: <Stamp /> },
    ...(menu.length > 0
      ? [
          {
            href: "/me/menu",
            label: options.words.menu,
            icon: servesFood(options.business) ? <Utensils /> : <ScrollText />,
          },
        ]
      : []),
    ...(options.ratings ? [{ href: "/me/rate", label: "Rate", icon: <Star /> }] : []),
    ...(options.invitations ? [{ href: "/me/invite", label: "Invite", icon: <UserPlus /> }] : []),
  ];
  const demo = demoInstance();
  return (
    <PhoneShell
      orgName={orgName}
      corexBrand={Boolean(demo)}
      places={guest ? places : []}
      back="Back to my card"
      banner={
        demo && !(await framed()) ? (
          <GuestDemoBar
            demo={demo.name}
            orgName={demo.orgName}
            accounts={demo.accounts.map(({ slug, label, name }) => ({ slug, label, name }))}
            current="guest"
            // The tour points at the guest's menu, which comes with the card.
            stops={guest ? (DEMO_TOURS[demo.name].guest ?? []) : []}
            quoteUrl={quoteUrl(demo)}
            enter={enterDemo}
          />
        ) : undefined
      }
    >
      {children}
    </PhoneShell>
  );
}
