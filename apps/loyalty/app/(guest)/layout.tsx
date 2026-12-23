import type { Metadata } from "next";
import type * as React from "react";
import { GuestShell } from "@/components/guest-shell";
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
  const [{ orgName }, guest] = await Promise.all([getWelcome(), getGuest()]);
  return (
    <GuestShell orgName={orgName} corexBrand={Boolean(demoInstance())} nav={guest ? [] : null}>
      {children}
    </GuestShell>
  );
}
