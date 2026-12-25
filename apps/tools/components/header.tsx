"use client";

import { CorexMark } from "@corex/ui/brand";
import { cn } from "@corex/ui/lib/utils";
import { Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { toolList, tools } from "@/content/tools";
import { website } from "@/lib/site";
import { ToolLink } from "./tool-link";

export function Header() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const active = (to: string) => path === to || path.startsWith(`${to}/`);
  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex min-h-[72px] w-full max-w-[1200px] items-center gap-3 px-[clamp(16px,4vw,40px)]">
        <ToolLink
          href="/"
          aria-label={`${tools.name} home`}
          onClick={close}
          className="mr-auto inline-flex min-h-11 items-center gap-2.5 font-display whitespace-nowrap"
        >
          <CorexMark />
          <span className="text-[22px] font-extrabold tracking-[-0.02em] text-primary max-lg:hidden">
            Core<span className="text-accent">X</span>
          </span>{" "}
          <span aria-hidden="true" className="mx-1 h-6 w-px bg-border-strong" />
          <span className="text-xl font-bold tracking-[-0.02em] text-ink">Tools</span>
        </ToolLink>
        <nav aria-label={tools.name} className="mr-auto hidden lg:block">
          <ul className="flex gap-1">
            {toolList.map((tool) => (
              <li key={tool.id}>
                <ToolLink
                  href={tool.path}
                  aria-current={active(tool.path) ? "page" : undefined}
                  className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-3 font-semibold text-ink transition-colors after:absolute after:inset-x-3 after:bottom-0.5 after:h-[3px] after:rounded-full after:bg-accent after:opacity-0 hover:text-primary aria-[current=page]:text-primary aria-[current=page]:after:opacity-100"
                >
                  {tool.short}
                </ToolLink>
              </li>
            ))}
          </ul>
        </nav>
        <a
          href={website.hub}
          className="hidden min-h-11 items-center rounded-lg px-2 text-[15px] font-bold text-ink-soft hover:text-primary lg:inline-flex"
        >
          Business Hub
        </a>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="tools-menu"
          aria-label={open ? "Close menu" : "Menu"}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex size-11 items-center justify-center rounded-lg border-[1.5px] border-border-strong bg-background text-ink lg:hidden"
        >
          {open ? (
            <X className="size-5" aria-hidden="true" />
          ) : (
            <Menu className="size-5" aria-hidden="true" />
          )}
        </button>
      </div>
      {open ? (
        <nav
          id="tools-menu"
          aria-label={tools.name}
          className="border-t border-border px-[clamp(16px,4vw,40px)] pt-1.5 pb-6 lg:hidden"
        >
          <ul>
            {toolList.map((tool) => (
              <li key={tool.id}>
                <ToolLink
                  href={tool.path}
                  onClick={close}
                  className={cn(
                    "block border-b border-border-subtle py-3.5 text-[19px] leading-tight font-bold",
                    active(tool.path) ? "text-primary" : "text-ink",
                  )}
                >
                  {tool.name}
                  <span className="block pt-1 text-[15px] font-normal text-muted">{tool.text}</span>
                </ToolLink>
              </li>
            ))}
            <li>
              <a
                href={website.hub}
                className="block border-b border-border-subtle py-3.5 text-[19px] leading-tight font-bold"
              >
                Business Hub
                <span className="block pt-1 text-[15px] font-normal text-muted">
                  Guides, workbooks and calculators
                </span>
              </a>
            </li>
          </ul>
        </nav>
      ) : null}
    </header>
  );
}
