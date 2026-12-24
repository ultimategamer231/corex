"use client";

import { ChevronDown, LogOut } from "lucide-react";
import type * as React from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../components/dropdown-menu";
import { cn } from "../lib/utils";
import { initials, withoutTitle } from "./nav-utils";
import type { ShellUser } from "./types";

export type UserMenuProps = {
  user: ShellUser;
  /** Extra menu items (for example "Change password"). */
  children?: React.ReactNode;
  /** Sign-out handler, typically a Server Action. Hidden when not provided. */
  onSignOut?: () => void | Promise<void>;
  className?: string;
};

/** What the account menu holds, in the top bar and at the foot of the sidebar. */
export function AccountItems({ user, children, onSignOut }: Omit<UserMenuProps, "className">) {
  return (
    <>
      <DropdownMenuLabel>
        <span className="block text-sm font-semibold text-ink">{user.displayName}</span>
        <span className="block text-xs text-muted">{user.roleLabel}</span>
      </DropdownMenuLabel>
      {children}
      {onSignOut ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void onSignOut()}>
            <LogOut aria-hidden="true" />
            Sign out
          </DropdownMenuItem>
        </>
      ) : null}
    </>
  );
}

/** The account menu in the top bar: on phones, and everywhere when there is no sidebar. */
export function UserMenu({ user, children, onSignOut, className }: UserMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "inline-flex min-h-11 items-center gap-2 rounded-lg px-1.5 text-left hover:bg-surface-muted md:pr-2.5",
          className,
        )}
      >
        <span
          aria-hidden="true"
          className="inline-flex size-8 items-center justify-center rounded-full bg-primary-dark text-xs font-bold text-white"
        >
          {initials(withoutTitle(user.displayName))}
        </span>
        {/* The visible name and role are the button's accessible name (WCAG 2.5.3). */}
        <span className="sr-only">Account menu for</span>{" "}
        <span className="sr-only flex-col leading-tight md:not-sr-only md:flex">
          <span className="text-sm font-semibold text-ink">{user.displayName}</span>
          <span className="text-xs text-muted">
            <span className="sr-only">,</span> {user.roleLabel}
          </span>
        </span>
        <ChevronDown className="hidden size-4 text-muted md:block" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <AccountItems user={user} onSignOut={onSignOut}>
          {children}
        </AccountItems>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
