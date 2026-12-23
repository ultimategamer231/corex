import { ScrollText, Star, UserPlus, Utensils } from "lucide-react";
import type { Metadata } from "next";
import type * as React from "react";
import { type GuestPlace, GuestShell } from "@/components/guest-shell";
import { demoInstance } from "@/lib/demo";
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
  const [{ orgName, options }, guest, menu] = await Promise.all([
    getWelcome(),
    getGuest(),
    getGuestMenu(),
  ]);
  const places: GuestPlace[] = [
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
  return (
    <GuestShell orgName={orgName} corexBrand={Boolean(demoInstance())} nav={guest ? places : null}>
      {children}
    </GuestShell>
  );
}
