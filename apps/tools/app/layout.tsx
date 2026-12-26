import { fontVariables } from "@corex/ui/fonts";
import { SkipLink } from "@corex/ui/shell";
import type { Metadata, Viewport } from "next";
import type * as React from "react";
import { Analytics } from "@/components/analytics";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { KeepOffline } from "@/components/keep-offline";
import { tools } from "@/content/tools";
import { siteUrl } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: tools.title, template: `%s | ${tools.name}` },
  description: tools.description,
  applicationName: tools.name,
};

export const viewport: Viewport = { themeColor: "#064644" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVariables}>
      <body className="flex min-h-dvh flex-col">
        <SkipLink />
        <Header />
        {children}
        <Footer />
        <KeepOffline />
        <Analytics />
      </body>
    </html>
  );
}
