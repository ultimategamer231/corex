import { Toaster } from "@corex/ui/components/sonner";
import { SerwistProvider } from "@serwist/turbopack/react";
import type { Metadata, Viewport } from "next";
import type * as React from "react";
import { fontVariables } from "@/lib/fonts";
import { words } from "@/words";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: words.app.name, template: `%s | ${words.app.name}` },
  description: words.app.about,
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#E3E6F5" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVariables}>
      <body>
        {/* Records saved offline sync in place, so the page is not reloaded on reconnect. */}
        <SerwistProvider
          swUrl="/serwist/sw.js"
          disable={process.env.NODE_ENV === "development"}
          reloadOnOnline={false}
        >
          {children}
        </SerwistProvider>
        <Toaster />
      </body>
    </html>
  );
}
