import { AuthShell } from "@corex/product/components/auth-pages";
import { connection } from "next/server";
import type * as React from "react";
import { demoInstance } from "@/lib/demo";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  // DEMO_MODE is read per request, never fixed at build time.
  await connection();
  return (
    <AuthShell product="Financial Management" demo={demoInstance()}>
      {children}
    </AuthShell>
  );
}
