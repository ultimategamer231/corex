import { AuthShell } from "@corex/product/components/auth-pages";
import { Opener } from "@corex/ui/components/opener";
import { connection } from "next/server";
import type * as React from "react";
import { OfflineApp } from "@/components/offline-app";
import { demoInstance } from "@/lib/demo";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  // DEMO_MODE is read per request, never fixed at build time.
  await connection();
  return (
    <>
      <Opener style="letters" name="Church Management" />
      <OfflineApp>
        <AuthShell demo={demoInstance()}>{children}</AuthShell>
      </OfflineApp>
    </>
  );
}
