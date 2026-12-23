import { DEMO_TOURS } from "@corex/core/demo-tours";
import { DemoBar } from "@corex/product/components/demo-bar";
import { OfflineShell } from "@corex/product/components/offline-shell";
import { quoteUrl } from "@corex/product/demo";
import type * as React from "react";
import { OfflineApp } from "@/components/offline-app";
import { demoInstance } from "@/lib/demo";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { roleLabel } from "@/lib/roles";
import { getSession } from "@/lib/session";
import { navFor } from "@/lib/shell";
import { enterDemo, signOut } from "../(auth)/actions";
import { syncOutbox } from "./sync-actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { member } = await getSession();
  const settings = await getSettings();
  const { words } = readOptions(settings.config);
  const demo = demoInstance();
  const account = demo?.accounts.find((a) => member.roles.includes(a.role));
  return (
    <OfflineApp>
      <OfflineShell
        app="loyalty"
        userId={member.userId}
        sync={syncOutbox}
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
          ) : undefined
        }
        org={{ name: settings.orgName, logoUrl: null, corexBrand: Boolean(demo) }}
        nav={navFor(member.roles)}
        user={{ displayName: member.displayName, roleLabel: roleLabel(member.roles, words.staff) }}
      >
        {children}
      </OfflineShell>
    </OfflineApp>
  );
}
