"use client";

import { CorexMark } from "@corex/ui/brand";
import { Button } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { Menu, MessageCircle, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { hub } from "@/content/hub/copy";
import { site } from "@/content/site";
import { whatsappLink } from "@/lib/contact";
import { type DemoChoice, TryDemoDialog } from "../try-demo";

export type HubNavItem = { id: string; title: string; text: string; slugs: string[] };

const searchField = "hub-search";

/** The hub's own header: one slim row, tools only, and one way back to the website. */
export function HubHeader({ nav, demos }: { nav: HubNavItem[]; demos: DemoChoice[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const slug = pathname.split("/")[2] ?? "";
  const close = () => setOpen(false);
  // Already on the front page: move to the field, ready to type.
  const focusSearch = () => {
    close();
    document.getElementById(searchField)?.focus({ preventScroll: true });
  };
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background">
      <div className="mx-auto flex min-h-[72px] w-full max-w-[1200px] items-center gap-3 px-[clamp(16px,4vw,40px)]">
        <Link
          href={hub.path}
          aria-label={`${site.shortName} ${hub.name} home`}
          onClick={close}
          className="mr-auto inline-flex min-h-11 items-center gap-2.5 font-display whitespace-nowrap"
        >
          <CorexMark />
          <span className="text-[22px] font-extrabold tracking-[-0.02em] text-primary max-lg:hidden">
            Core<span className="text-accent">X</span>
          </span>{" "}
          <span aria-hidden="true" className="mx-1 h-6 w-px bg-border-strong" />
          <span className="text-xl font-bold tracking-[-0.02em] text-ink">{hub.name}</span>
        </Link>
        <nav aria-label={hub.name} className="mr-auto hidden items-center lg:flex">
          {nav.map((item) => (
            <Link
              key={item.id}
              href={`${hub.path}#${item.id}`}
              data-active={item.slugs.includes(slug)}
              className="relative inline-flex min-h-11 items-center rounded-md px-3 text-base font-semibold text-ink transition-colors after:absolute after:inset-x-3 after:bottom-0.5 after:h-[3px] after:rounded-full after:bg-accent after:opacity-0 hover:text-primary data-[active=true]:text-primary data-[active=true]:after:opacity-100"
            >
              {item.title}
            </Link>
          ))}
        </nav>
        <Button
          asChild
          variant="ghost"
          className="bg-tint text-primary-dark hover:bg-tint hover:text-primary max-lg:size-11 max-lg:px-0"
        >
          <Link href={`${hub.path}#search`} onClick={focusSearch}>
            <Search aria-hidden="true" />
            <span className="max-lg:sr-only">{hub.menu.search}</span>
            <span className="sr-only">{hub.menu.searchLong.replace(hub.menu.search, "")}</span>
          </Link>
        </Button>
        <Button asChild variant="ghost" className="px-2 text-ink-soft max-lg:hidden">
          <Link href="/">{hub.menu.website}</Link>
        </Button>
        <TryDemoDialog choices={demos} variant="outline" className="max-lg:hidden">
          {hub.menu.demo}
        </TryDemoDialog>
        <button
          type="button"
          className="inline-flex min-h-11 min-w-11 items-center gap-2 rounded-lg border-[1.5px] border-border-strong bg-background px-3.5 text-[15px] font-semibold text-ink lg:hidden"
          aria-expanded={open}
          aria-controls="hub-menu"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? (
            <X className="size-5" aria-hidden="true" />
          ) : (
            <Menu className="size-5" aria-hidden="true" />
          )}
          {open ? "Close" : "Menu"}
        </button>
      </div>
      {open ? (
        <nav
          id="hub-menu"
          aria-label={hub.name}
          className="max-h-[calc(100dvh-72px)] overflow-y-auto border-t border-border px-[clamp(16px,4vw,40px)] pt-1.5 pb-6 lg:hidden"
        >
          <ul>
            {nav.map((item) => (
              <li key={item.id}>
                <Link
                  href={`${hub.path}#${item.id}`}
                  onClick={close}
                  className={cn(
                    "flex items-center justify-between gap-4 border-b border-border-subtle py-3.5 text-[19px] leading-tight font-bold",
                    item.slugs.includes(slug) ? "text-primary" : "text-ink",
                  )}
                >
                  <span>
                    {item.title}
                    <span className="block pt-1 text-[15px] font-normal text-muted">
                      {item.text}
                    </span>
                  </span>
                  <span className="text-base text-primary">{item.slugs.length}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
            <TryDemoDialog choices={demos} variant="primary" size="lg">
              {hub.menu.demo}
            </TryDemoDialog>
            <Button asChild variant="outline" size="lg">
              <Link href="/">{hub.menu.website}</Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <a href={whatsappLink("Hello Corex, I am in the Business Hub.")}>
                <MessageCircle aria-hidden="true" />
                {hub.menu.whatsapp}
              </a>
            </Button>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
