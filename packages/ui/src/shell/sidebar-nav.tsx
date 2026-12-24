"use client";

import { PanelLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import type * as React from "react";
import { cn } from "../lib/utils";
import { isNavItemActive } from "./nav-utils";
import { NavCount } from "./nav-count";
import type { ShellNavItem } from "./types";

type SidebarNavProps = {
  items: ShellNavItem[];
  pathname: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /** The person's card at the foot. */
  children?: React.ReactNode;
};

/** Desktop sidebar (md and up). Collapses to an icon rail; labels stay available to screen readers. */
export function SidebarNav({
  items,
  pathname,
  collapsed,
  onToggleCollapsed,
  children,
}: SidebarNavProps) {
  // A banner above the top bar pushes the sidebar down until the page scrolls, so its height
  // follows the space that is left. Otherwise the foot would lie below the screen.
  const aside = useRef<HTMLElement>(null);
  useEffect(() => {
    const fit = () => {
      const el = aside.current;
      if (el) el.style.height = `calc(100dvh - ${Math.max(el.getBoundingClientRect().top, 64)}px)`;
    };
    fit();
    window.addEventListener("scroll", fit, { passive: true });
    window.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("scroll", fit);
      window.removeEventListener("resize", fit);
    };
  }, []);
  return (
    <aside
      ref={aside}
      data-collapsed={collapsed}
      className={cn(
        "dark-surface sticky top-16 hidden h-[calc(100dvh-4rem)] shrink-0 flex-col bg-primary-dark md:flex",
        collapsed ? "w-[76px]" : "w-60",
      )}
    >
      <div
        className={cn(
          "flex items-center pt-3 pb-1",
          collapsed ? "justify-center" : "justify-between pr-3 pl-6",
        )}
      >
        {collapsed ? null : (
          <p aria-hidden="true" className="text-[13px] font-semibold text-on-dark-muted">
            Menu
          </p>
        )}
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="inline-flex size-11 items-center justify-center rounded-lg text-on-dark-muted transition-colors duration-150 hover:bg-white/10 hover:text-white"
        >
          <PanelLeft className="size-5" aria-hidden="true" />
        </button>
      </div>
      <nav
        aria-label="Main"
        className={cn(
          "flex flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-3 pb-3",
          // A thin bar in the sidebar's own colors, seen while the pointer or the keyboard is here.
          collapsed
            ? "[scrollbar-width:none]"
            : "[scrollbar-width:thin] [scrollbar-color:transparent_transparent] focus-within:[scrollbar-color:rgb(255_255_255/0.3)_transparent] hover:[scrollbar-color:rgb(255_255_255/0.3)_transparent]",
        )}
      >
        <ul className="flex flex-col gap-1">
          {items.map((item, index) => {
            const active = isNavItemActive(item, pathname);
            const heading =
              item.group && item.group !== items[index - 1]?.group ? item.group : null;
            return (
              <li key={item.href}>
                {heading ? (
                  collapsed ? (
                    <span aria-hidden="true" className="mx-3 my-2 block h-px bg-white/15" />
                  ) : (
                    <p className="px-3 pt-4 pb-1 text-[13px] font-semibold text-on-dark-muted">
                      {heading}
                    </p>
                  )
                ) : null}
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] font-semibold transition-colors duration-150",
                    "[&_svg]:size-5 [&_svg]:shrink-0",
                    active
                      ? "bg-primary text-white"
                      : "text-on-dark-muted hover:bg-white/10 hover:text-white",
                    collapsed && "relative justify-center px-0",
                  )}
                >
                  <span aria-hidden="true">{item.icon}</span>
                  <span className={cn(collapsed && "sr-only")}>{item.label}</span>
                  <NavCount
                    waiting={item.waiting}
                    className={collapsed ? "absolute top-0.5 right-0.5" : "ml-auto"}
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {children}
    </aside>
  );
}
