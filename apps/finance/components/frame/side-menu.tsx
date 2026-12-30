"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@corex/ui/components/dropdown-menu";
import { FittedName, initials } from "@corex/ui/shell";
import { cn } from "@corex/ui/lib/utils";
import { ChevronDown, LogOut, PanelLeftClose, PanelLeftOpen, Smartphone } from "lucide-react";
import Link from "next/link";
import { LogoMark } from "@/components/logo-mark";
import { rightsIn, type MenuGroup } from "@/lib/shell";
import type { View } from "@/lib/view";
import { words } from "@/words";
import { Add } from "./add";
import type { FrameOrg, FrameUser } from "./frame";
import { MenuLink } from "./menu-link";
import { ViewSwitch } from "./view-switch";

const W = words.menu;

export function Face({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

/** The light menu at the side: pages like the index tabs of a binder. */
export function SideMenu({
  org,
  above,
  user,
  groups,
  pathname,
  view,
  reads,
  onView,
  folded,
  onFold,
  onSignOut,
}: {
  org: FrameOrg;
  /** The height of the line above the menu, in pixels. */
  above: number;
  user: FrameUser;
  groups: MenuGroup[];
  pathname: string;
  view: View;
  /** An outside accountant: nothing to add, no other view and no device. */
  reads: boolean;
  onView: (view: View) => void;
  folded: boolean;
  onFold: () => void;
  onSignOut: () => void;
}) {
  const Fold = folded ? PanelLeftOpen : PanelLeftClose;
  return (
    <aside
      className={cn(
        "bg-menu hidden shrink-0 md:block",
        "transition-[width] duration-200 ease-out motion-reduce:transition-none",
        folded ? "w-[76px]" : "w-[252px]",
      )}
    >
      <div
        className="sticky top-0 flex flex-col gap-3.5 py-[18px] pl-3.5"
        style={{ height: `calc(100dvh - ${above}px)` }}
      >
        <div className="flex min-h-11 items-center gap-[11px] px-1.5">
          <LogoMark className="size-9 shrink-0" />
          <div className={cn("min-w-0 pr-2", folded && "sr-only")}>
            <p className="font-display text-base leading-tight font-bold text-ink">{org.name}</p>
            {org.place ? <p className="truncate text-[13px] text-muted">{org.place}</p> : null}
          </div>
        </div>
        {view !== "staff" && !reads && !folded ? (
          <div className="pr-3.5">
            <ViewSwitch view={view} onChange={onView} />
          </div>
        ) : null}
        {reads ? null : (
          <div className="pr-3.5">
            <Add office={view !== "staff"} may={rightsIn(groups)} folded={folded} />
          </div>
        )}
        <nav
          aria-label={W.main}
          // The first and last tab curve 14px beyond themselves.
          className="-mt-2 flex min-h-0 flex-1 [scrollbar-width:thin] flex-col gap-2 overflow-x-hidden overflow-y-auto overscroll-contain py-2"
        >
          {groups.map((group, i) => (
            <div key={group.label ?? i} className="flex flex-col gap-0.5">
              {group.label ? (
                folded ? (
                  <span aria-hidden="true" className="bg-menu-line mt-1.5 mr-5 mb-2 ml-2 h-px" />
                ) : (
                  <p className="px-3.5 pt-1.5 pb-1 text-[13px] font-semibold text-muted">
                    {group.label}
                  </p>
                )
              ) : null}
              {group.pages.map((page) => (
                <MenuLink key={page.href} page={page} pathname={pathname} folded={folded} />
              ))}
            </div>
          ))}
        </nav>
        <div className="flex flex-col gap-1.5 pr-3.5">
          <button
            type="button"
            onClick={onFold}
            aria-label={folded ? W.unfold : undefined}
            title={folded ? W.unfold : undefined}
            className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted transition-colors duration-150 hover:text-primary"
          >
            <Fold className="size-5 shrink-0" aria-hidden="true" />
            {folded ? null : W.fold}
          </button>
          <div className="border-menu-line border-t pt-1.5">
            <DropdownMenu>
              <DropdownMenuTrigger
                title={folded ? `${user.name}, ${user.role}` : undefined}
                className="hover:bg-menu-switch/60 data-[state=open]:bg-menu-switch/60 flex min-h-14 w-full min-w-0 items-center gap-2.5 rounded-lg px-1 text-left transition-colors duration-150"
              >
                <Face name={user.name} />
                <span className="sr-only">{W.accountOf}</span>{" "}
                <span className={cn("min-w-0 flex-1 text-sm leading-tight", folded && "sr-only")}>
                  <FittedName name={user.name} className="font-semibold text-ink" />
                  <span className="block truncate text-muted">
                    <span className="sr-only">,</span> {user.role}
                  </span>
                </span>
                {folded ? null : (
                  <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden="true" />
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="min-w-56">
                <DropdownMenuLabel>
                  <span className="block text-sm font-semibold text-ink">{user.name}</span>
                  <span className="block text-[13px] text-muted">{user.role}</span>
                </DropdownMenuLabel>
                {reads ? null : (
                  <DropdownMenuItem asChild>
                    <Link href="/device">
                      <Smartphone aria-hidden="true" />
                      {words.device.menu}
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={onSignOut}>
                  <LogOut aria-hidden="true" />
                  {W.signOut}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
    </aside>
  );
}
