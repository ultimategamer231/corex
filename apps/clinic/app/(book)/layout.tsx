import { DEMO_TOURS } from "@corex/core/demo-tours";
import { GuestDemoBar } from "@corex/product/components/demo-bar";
import { quoteUrl } from "@corex/product/demo";
import { requireNotClosed } from "@corex/product/subscription";
import type { Metadata } from "next";
import type * as React from "react";
import { enterDemo } from "@/app/(auth)/actions";
import { demoInstance } from "@/lib/demo";
import { getWelcome } from "@/lib/online";

export async function generateMetadata(): Promise<Metadata> {
  const { org_name } = await getWelcome();
  return {
    title: { default: org_name, template: `%s | ${org_name}` },
    description: `Book a visit at ${org_name}.`,
    // The app that staff install is not for patients.
    manifest: null,
  };
}

export default async function BookLayout({ children }: { children: React.ReactNode }) {
  await requireNotClosed();
  const demo = demoInstance();
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      {demo ? (
        <GuestDemoBar
          demo={demo.name}
          orgName={demo.orgName}
          accounts={demo.accounts.map(({ slug, label, name }) => ({ slug, label, name }))}
          current="patient"
          stops={DEMO_TOURS[demo.name].patient ?? []}
          quoteUrl={quoteUrl(demo)}
          enter={enterDemo}
        />
      ) : null}
      {children}
    </div>
  );
}
