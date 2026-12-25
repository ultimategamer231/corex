import { DEMO_TOURS } from "@corex/core/demo-tours";
import { GuestDemoBar } from "@corex/product/components/demo-bar";
import { type PhonePlace, PhoneShell } from "@corex/product/components/phone-shell";
import { quoteUrl } from "@corex/product/demo";
import { requireNotClosed } from "@corex/product/subscription";
import { Initials } from "@corex/ui/components/initials";
import { BookOpen, CalendarDays, HandCoins, IdCard } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type * as React from "react";
import { enterDemo } from "@/app/(auth)/actions";
import { demoInstance } from "@/lib/demo";
import { getChurch, getMe } from "@/lib/my";

export async function generateMetadata(): Promise<Metadata> {
  const { orgName } = await getChurch();
  return {
    title: { default: orgName, template: `%s | ${orgName}` },
    description: `Your page at ${orgName}.`,
    manifest: "/my/app.webmanifest",
  };
}

const PLACES: PhonePlace[] = [
  { href: "/my", label: "My card", icon: <IdCard /> },
  { href: "/my/giving", label: "Giving", icon: <HandCoins /> },
  { href: "/my/events", label: "Events", icon: <CalendarDays /> },
  { href: "/my/bible", label: "Bible", icon: <BookOpen /> },
];

export default async function MemberLayout({ children }: { children: React.ReactNode }) {
  await requireNotClosed();
  const [{ orgName }, me] = await Promise.all([getChurch(), getMe()]);
  const demo = demoInstance();
  return (
    <PhoneShell
      orgName={orgName}
      corexBrand={Boolean(demo)}
      places={me ? PLACES : []}
      wide={["/my/bible"]}
      banner={
        demo ? (
          <GuestDemoBar
            demo={demo.name}
            orgName={demo.orgName}
            accounts={demo.accounts.map(({ slug, label, name }) => ({ slug, label, name }))}
            current="member"
            // The tour points at the member's menu, which comes with the page.
            stops={me ? (DEMO_TOURS[demo.name].member ?? []) : []}
            quoteUrl={quoteUrl(demo)}
            enter={enterDemo}
          />
        ) : undefined
      }
      corner={
        me ? (
          <Link href="/my/phones" className="rounded-full">
            <Initials name={`${me.first_name} ${me.last_name}`} className="size-11 text-[15px]" />
            <span className="sr-only">My phones</span>
          </Link>
        ) : undefined
      }
    >
      {children}
    </PhoneShell>
  );
}
