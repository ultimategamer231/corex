import { Star, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import type * as React from "react";
import { type GuestPlace, GuestShell } from "@/components/guest-shell";
import { demoInstance } from "@/lib/demo";
import { getGuest, getWelcome } from "@/lib/guest";

export async function generateMetadata(): Promise<Metadata> {
  const { orgName } = await getWelcome();
  return {
    title: { default: orgName, template: `%s | ${orgName}` },
    description: `Your stamp card at ${orgName}.`,
    manifest: "/card.webmanifest",
  };
}

export default async function GuestLayout({ children }: { children: React.ReactNode }) {
  const [{ orgName, options }, guest] = await Promise.all([getWelcome(), getGuest()]);
  const places: GuestPlace[] = [
    ...(options.ratings ? [{ href: "/me/rate", label: "Rate", icon: <Star /> }] : []),
    ...(options.invitations ? [{ href: "/me/invite", label: "Invite", icon: <UserPlus /> }] : []),
  ];
  return (
    <GuestShell orgName={orgName} corexBrand={Boolean(demoInstance())} nav={guest ? places : null}>
      {children}
    </GuestShell>
  );
}
