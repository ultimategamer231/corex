import { DEMO_TOURS } from "@corex/core/demo-tours";
import { DemoBar } from "@corex/product/components/demo-bar";
import { SubscriptionNotice } from "@corex/product/components/subscription-notice";
import { quoteUrl } from "@corex/product/demo";
import { Opener } from "@corex/ui/components/opener";
import { GlobalSearch } from "@corex/ui/shell";
import type * as React from "react";
import { HotelShell } from "@/components/hotel-shell";
import { OfflineApp } from "@/components/offline-app";
import { demoInstance } from "@/lib/demo";
import { getFeatures } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { DESK, roleLabel } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { navFor } from "@/lib/shell";
import { menuWaiting } from "@/lib/waiting";
import { enterDemo, signOut } from "../(auth)/actions";
import { searchAll } from "./search-actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { member } = await getSession();
  const [settings, waiting, features] = await Promise.all([
    getSettings(),
    menuWaiting(),
    getFeatures(),
  ]);
  const demo = demoInstance();
  const account = demo?.accounts.find((a) => member.roles.includes(a.role));
  return (
    <>
      <Opener style="work" />
      <OfflineApp>
        <HotelShell
          me={{
            id: member.userId,
            name: member.displayName,
            roles: member.roles,
            org: settings.orgName,
            features: [...features.on],
          }}
          signOut={signOut}
          banner={
            demo && account ? (
              <DemoBar
                demo={demo.name}
                orgName={demo.orgName}
                accounts={demo.accounts.map(({ slug, label, name }) => ({ slug, label, name }))}
                current={account.slug}
                stops={DEMO_TOURS[demo.name][account.slug] ?? []}
                quoteUrl={quoteUrl(demo)}
                enter={enterDemo}
              />
            ) : (
              <SubscriptionNotice
                isAdmin={member.roles.includes("admin")}
                orgName={settings.orgName}
              />
            )
          }
          org={{ name: settings.orgName, logoUrl: null, corexBrand: Boolean(demo) }}
          topBarActions={
            memberHas(member, DESK) ? (
              <GlobalSearch
                search={searchAll}
                groups={[
                  ["guest", "Guests"],
                  ["booking", "Bookings"],
                  ["room", "Rooms"],
                  ["page", "Pages"],
                ]}
                description="Guests by name or phone, bookings by number, rooms, and pages."
                placeholder="Guest, booking or room"
              />
            ) : undefined
          }
          nav={navFor(member.roles, features.on, waiting)}
          user={{ displayName: member.displayName, roleLabel: roleLabel(member.roles) }}
        >
          {children}
        </HotelShell>
      </OfflineApp>
    </>
  );
}
