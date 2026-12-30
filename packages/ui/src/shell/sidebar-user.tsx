"use client";

import { LogOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "../components/dropdown-menu";
import { cn } from "../lib/utils";
import { initials, shorterNames, withoutTitle } from "./nav-utils";
import { useOnlineStatus } from "./use-online-status";
import { AccountItems, type UserMenuProps } from "./user-menu";

/** A name on one line: in full when it fits, else the longest shorter form that does. */
export function FittedName({ name, className }: { name: string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const [fits, setFits] = useState(0);
  const forms = [name, ...shorterNames(name)];

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // Also runs when the font arrives and when the sidebar opens.
    const observer = new ResizeObserver(() => {
      // Exact widths: a name half a pixel too wide already loses its last letters.
      const room = el.getBoundingClientRect().width;
      const samples = [...el.querySelectorAll("[data-sample]")];
      const first = samples.findIndex((sample) => sample.getBoundingClientRect().width <= room);
      setFits(first === -1 ? samples.length - 1 : first);
    });
    observer.observe(el);
    for (const sample of el.querySelectorAll("[data-sample]")) observer.observe(sample);
    return () => observer.disconnect();
  }, [name]);

  return (
    <span ref={box} className={cn("relative block overflow-hidden", className)}>
      {/* Screen readers always get the whole name. */}
      <span className="sr-only">{name}</span>
      <span aria-hidden="true" className="block truncate">
        {forms[fits] ?? name}
      </span>
      {forms.map((form, i) => (
        <span
          key={i}
          data-sample=""
          aria-hidden="true"
          className="invisible absolute top-0 left-0 whitespace-nowrap"
        >
          {form}
        </span>
      ))}
    </span>
  );
}

type SidebarUserProps = Omit<UserMenuProps, "className"> & { collapsed: boolean };

/** The person at the foot of the sidebar: initials, connection, account menu and sign out. */
export function SidebarUser({ user, children, onSignOut, collapsed }: SidebarUserProps) {
  const online = useOnlineStatus();
  return (
    <div
      className={cn(
        "flex items-center gap-1 border-t border-white/10 p-2",
        collapsed && "justify-center",
      )}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          title={`${user.displayName}, ${user.roleLabel}`}
          className={cn(
            "flex min-h-14 min-w-0 items-center gap-2.5 rounded-lg px-1.5 text-left transition-colors duration-150 hover:bg-white/10 data-[state=open]:bg-white/10",
            !collapsed && "flex-1",
          )}
        >
          <span aria-hidden="true" className="relative shrink-0">
            <span className="flex size-10 items-center justify-center rounded-full bg-primary text-sm font-bold text-white ring-1 ring-white/25">
              {initials(withoutTitle(user.displayName))}
            </span>
            {/* The words are in the top bar's badge. */}
            <span
              data-state={online ? "online" : "offline"}
              className={cn(
                "absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full border-2 border-primary-dark",
                online ? "bg-online-on-dark" : "bg-offline-on-dark",
              )}
            />
          </span>
          <span className="sr-only">Account menu for</span>{" "}
          <span className={cn("min-w-0 flex-1 leading-tight", collapsed && "sr-only")}>
            <FittedName name={user.displayName} className="text-sm font-bold text-white" />
            <span className="block truncate text-[13px] text-on-dark-muted">
              <span className="sr-only">,</span> {user.roleLabel}
            </span>
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start">
          <AccountItems user={user} onSignOut={onSignOut}>
            {children}
          </AccountItems>
        </DropdownMenuContent>
      </DropdownMenu>
      {onSignOut && !collapsed ? (
        <button
          type="button"
          onClick={() => void onSignOut()}
          aria-label="Sign out"
          title="Sign out"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-on-dark-muted transition-colors duration-150 hover:bg-white/10 hover:text-white"
        >
          <LogOut className="size-5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
