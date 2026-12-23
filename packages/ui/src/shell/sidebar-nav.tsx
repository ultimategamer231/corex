"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Link from "next/link";
import { cn } from "../lib/utils";
import { isNavItemActive } from "./nav-utils";
import { NavCount } from "./nav-count";
import type { ShellNavItem } from "./types";

type SidebarNavProps = {
  items: ShellNavItem[];
  pathname: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
};

/** Desktop sidebar (md and up). Collapses to an icon rail; labels stay available to screen readers. */
export function SidebarNav({ items, pathname, collapsed, onToggleCollapsed }: SidebarNavProps) {
  return (
    <aside
      data-collapsed={collapsed}
      className={cn(
        "dark-surface sticky top-16 hidden h-[calc(100dvh-4rem)] shrink-0 flex-col bg-primary-dark md:flex",
        collapsed ? "w-[76px]" : "w-60",
      )}
    >
      <nav aria-label="Main" className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 pt-4">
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
      <div className="border-t border-white/10 p-3">
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-expanded={!collapsed}
          className={cn(
            "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-semibold text-on-dark-muted hover:bg-white/10 hover:text-white",
            collapsed && "justify-center px-0",
          )}
        >
          {collapsed ? (
            <PanelLeftOpen className="size-5" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="size-5" aria-hidden="true" />
          )}
          <span className={cn(collapsed && "sr-only")}>
            {collapsed ? "Expand sidebar" : "Collapse sidebar"}
          </span>
        </button>
      </div>
    </aside>
  );
}
