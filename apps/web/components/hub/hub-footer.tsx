import { CorexLogo } from "@corex/ui/brand";
import Link from "next/link";
import { freeTools, toolsUrl } from "@/content/free-tools";
import { hub } from "@/content/hub/copy";
import { site } from "@/content/site";
import { Column, ContactColumn, FooterLink } from "../site-footer";
import type { HubNavItem } from "./hub-header";

export function HubFooter({ nav }: { nav: HubNavItem[] }) {
  return (
    <footer className="dark-surface bg-primary-darker pt-[clamp(48px,6vw,80px)] pb-6 text-white">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-12 px-[clamp(16px,4vw,40px)]">
        <div className="grid grid-cols-1 gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-[minmax(240px,1.4fr)_auto_auto_auto] lg:justify-between">
          <div className="flex flex-col gap-5">
            <Link
              href="/"
              aria-label={`${site.name} home`}
              className="inline-flex min-h-11 items-center self-start"
            >
              <CorexLogo tone="dark" />
            </Link>
            <p className="max-w-[320px] text-[15px] leading-relaxed text-on-dark">
              {hub.footerLead}
            </p>
          </div>
          <Column id="hub-footer-tools" title={hub.tools.title}>
            <ul>
              {nav.map((item) => (
                <FooterLink key={item.id} href={`${hub.path}#${item.id}`}>
                  {item.title}
                </FooterLink>
              ))}
            </ul>
          </Column>
          <Column id="hub-footer-corex" title="Corex">
            <ul>
              <FooterLink href="/">{hub.menu.website}</FooterLink>
              <FooterLink href="/software">Our software</FooterLink>
              {freeTools.live ? <FooterLink href={toolsUrl()}>{freeTools.name}</FooterLink> : null}
              <FooterLink href="/pricing">Pricing</FooterLink>
              <FooterLink href="/contact">Contact</FooterLink>
            </ul>
          </Column>
          <ContactColumn />
        </div>
        <div className="flex flex-col gap-3 border-t border-white/15 pt-6 text-sm text-on-dark-muted md:flex-row md:items-center md:justify-between">
          <p>
            © {new Date().getFullYear()} {site.name}. All rights reserved.
          </p>
          <nav aria-label="Legal">
            <ul className="flex flex-wrap gap-x-5">
              {[
                ["/legal/terms", "Terms"],
                ["/legal/privacy", "Privacy"],
              ].map(([href, label]) => (
                <li key={href}>
                  <Link
                    href={href ?? "/"}
                    className="inline-flex min-h-11 min-w-11 items-center hover:text-white hover:underline"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </footer>
  );
}
