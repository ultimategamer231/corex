"use client";

import { Button, buttonVariants } from "@corex/ui/components/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@corex/ui/components/sheet";
import { isNavItemActive } from "@corex/ui/shell";
import { cn } from "@corex/ui/lib/utils";
import { Ellipsis } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { rightsIn, barFor, type MenuGroup, type MenuPage } from "@/lib/shell";
import type { View } from "@/lib/view";
import { words } from "@/words";
import { Add } from "./add";
import type { FrameUser } from "./frame";
import { MenuLink } from "./menu-link";
import { Face } from "./side-menu";
import { ViewSwitch } from "./view-switch";

const W = words.menu;
const ITEM =
  "flex min-h-[52px] w-full flex-col items-center justify-center gap-[3px] text-xs font-semibold [&_svg]:size-[22px]";

/** The bar at the bottom of a phone. "More" opens the whole menu. */
export function PhoneMenu({
  user,
  groups,
  pathname,
  view,
  reads,
  onView,
  onSignOut,
}: {
  user: FrameUser;
  groups: MenuGroup[];
  pathname: string;
  view: View;
  reads: boolean;
  onView: (view: View) => void;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const bar = barFor(groups, reads);
  const [home, money, ...rest] = bar;
  const elsewhere = !bar.some((page) => isNavItemActive(page, pathname));
  const item = (page: MenuPage | undefined) => {
    if (!page) return null;
    const active = isNavItemActive(page, pathname);
    return (
      <li key={page.href}>
        <Link
          href={page.href}
          aria-current={active ? "page" : undefined}
          className={cn(ITEM, active ? "text-primary" : "text-muted hover:text-ink")}
        >
          <span aria-hidden="true">{page.icon}</span>
          <span className="max-w-full truncate">{page.short ?? page.label}</span>
        </Link>
      </li>
    );
  };
  return (
    <nav
      aria-label={W.main}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background px-1.5 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))] md:hidden"
    >
      <ul className="grid grid-cols-5">
        {item(home)}
        {item(money)}
        {reads ? null : (
          <li>
            <Add office={view !== "staff"} may={rightsIn(groups)} bar />
          </li>
        )}
        {rest.map(item)}
        <li>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger
              data-tour-more=""
              className={cn(ITEM, elsewhere ? "text-primary" : "text-muted hover:text-ink")}
            >
              <Ellipsis aria-hidden="true" />
              {W.more}
            </SheetTrigger>
            <SheetContent
              side="bottom"
              className="gap-4 px-4 pt-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
            >
              <SheetTitle className="sr-only">{W.more}</SheetTitle>
              <SheetDescription className="sr-only">{W.moreAbout}</SheetDescription>
              <div className="flex items-center gap-2.5 pr-12">
                <Face name={user.name} className="size-11" />
                <p className="text-[15px] leading-tight">
                  <span className="font-semibold text-ink">{user.name}</span>
                  <br />
                  <span className="text-sm text-muted">{user.role}</span>
                </p>
              </div>
              {view !== "staff" && !reads ? (
                <ViewSwitch
                  view={view}
                  onChange={(next) => {
                    setOpen(false);
                    onView(next);
                  }}
                />
              ) : null}
              <div className="grid grid-cols-1 gap-x-3 gap-y-3 min-[380px]:grid-cols-2">
                {groups.map((group, i) => (
                  <div
                    key={group.label ?? i}
                    className={cn("flex flex-col gap-0.5", !group.label && "justify-end")}
                  >
                    {group.label ? (
                      <p className="px-3.5 pb-1 text-[13px] font-semibold text-muted">
                        {group.label}
                      </p>
                    ) : null}
                    {group.pages.map((page) => (
                      <MenuLink
                        key={page.href}
                        page={page}
                        pathname={pathname}
                        sheet
                        onOpen={() => setOpen(false)}
                      />
                    ))}
                  </div>
                ))}
              </div>
              <div className={cn("grid gap-3", !reads && "grid-cols-2")}>
                {reads ? null : (
                  <Link
                    href="/device"
                    onClick={() => setOpen(false)}
                    className={buttonVariants({ variant: "secondary" })}
                  >
                    {words.device.menu}
                  </Link>
                )}
                <Button variant="secondary" onClick={onSignOut}>
                  {W.signOutPhone}
                </Button>
              </div>
            </SheetContent>
          </Sheet>
        </li>
      </ul>
    </nav>
  );
}
