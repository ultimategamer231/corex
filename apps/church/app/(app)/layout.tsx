import { DEMO_TOURS } from "@corex/core/demo-tours";
import { DemoBar } from "@corex/product/components/demo-bar";
import { OfflineShell } from "@corex/product/components/offline-shell";
import { quoteUrl } from "@corex/product/demo";
import { GlobalSearch } from "@corex/ui/shell";
import type * as React from "react";
import { OfflineApp } from "@/components/offline-app";
import { demoInstance } from "@/lib/demo";
import { getSettings } from "@/lib/org";
import { COUNTERS, OFFICE, roleLabel } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { navFor } from "@/lib/shell";
import { menuWaiting } from "@/lib/waiting";
import { enterDemo, signOut } from "../(auth)/actions";
import { searchAll } from "./search-actions";
import { syncOutbox } from "./sync-actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { member } = await getSession();
  const [settings, waiting] = await Promise.all([getSettings(), menuWaiting()]);
  const demo = demoInstance();
  const account = demo?.accounts.find((a) => member.roles.includes(a.role));
  return (
    <OfflineApp>
      <OfflineShell
        app="church"
        userId={member.userId}
        sync={syncOutbox}
        signOut={signOut}
        quietPaths={["/door"]}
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
          ) : undefined
        }
        org={{ name: settings.orgName, logoUrl: null, corexBrand: Boolean(demo) }}
        topBarActions={
          memberHas(member, COUNTERS) ? (
            <GlobalSearch
              search={searchAll}
              groups={[
                ["member", "Members"],
                ["page", "Pages"],
              ]}
              description={
                memberHas(member, OFFICE)
                  ? "Members by name, number or phone, and pages."
                  : "Members by name or number, and pages."
              }
              placeholder={memberHas(member, OFFICE) ? "Name, number or phone" : "Name or number"}
            />
          ) : undefined
        }
        nav={navFor(member.roles, waiting)}
        user={{ displayName: member.displayName, roleLabel: roleLabel(member.roles) }}
      >
        {children}
      </OfflineShell>
    </OfflineApp>
  );
}
