import type { Metadata } from "next";
import type * as React from "react";
import { getWelcome } from "@/lib/online";

export async function generateMetadata(): Promise<Metadata> {
  const { org_name } = await getWelcome();
  return {
    title: { absolute: org_name, template: `%s | ${org_name}` },
    description: `Book a room at ${org_name}.`,
    // The app that staff install is not for guests.
    manifest: null,
  };
}

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh flex-col bg-surface">{children}</div>;
}
