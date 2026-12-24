"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@corex/ui/components/dropdown-menu";
import { toast } from "@corex/ui/components/sonner";
import { cn } from "@corex/ui/lib/utils";
import { Check, ChevronDown, Loader2, MapPin } from "lucide-react";
import { useRouter } from "next/navigation";
import type * as React from "react";
import { useTransition } from "react";
import { chooseBranch } from "@/app/(app)/branch-actions";
import type { Branch } from "@/lib/branches";

/** Looks at one branch, or at all of them (null), and stays on the same page. */
function useChooseBranch() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const choose = (id: string | null, to?: string) =>
    start(async () => {
      try {
        await chooseBranch(id);
      } catch {
        toast.error("There is no connection. The branch was not changed.");
        return;
      }
      if (to) {
        router.push(to);
        return;
      }
      // Page 5 of one branch is not page 5 of another.
      const url = new URL(window.location.href);
      if (!url.searchParams.has("page")) return;
      url.searchParams.delete("page");
      router.replace(`${url.pathname}${url.search}`);
    });
  return { pending, choose };
}

/** Which branch somebody with several is looking at. */
export function BranchSwitcher({
  branches,
  current,
  allLabel,
  className,
}: {
  branches: Branch[];
  current: string | null;
  allLabel: string;
  className?: string;
}) {
  const { pending, choose } = useChooseBranch();
  const options: { id: string | null; name: string }[] = [
    { id: null, name: allLabel },
    ...branches,
  ];
  const name = options.find((o) => o.id === current)?.name ?? allLabel;
  const Icon = pending ? Loader2 : MapPin;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={pending}
        aria-busy={pending}
        className={cn(
          "inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg border border-primary bg-tint px-3 text-[15px] font-semibold text-primary-dark hover:bg-surface-muted",
          className,
        )}
      >
        <Icon
          aria-hidden="true"
          className={cn("size-[18px] shrink-0", pending && "motion-safe:animate-spin")}
        />
        <span className="sr-only">Branch:</span>
        <span className="truncate">{name}</span>
        <ChevronDown aria-hidden="true" className="ml-auto size-4 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[70dvh] overflow-y-auto">
        {options.map((o) => (
          <DropdownMenuItem key={o.id ?? "all"} onSelect={() => choose(o.id)}>
            <Check aria-hidden="true" className={cn(o.id !== current && "invisible")} />
            <span className="min-w-0 break-words">{o.name}</span>
            {o.id === current ? <span className="sr-only">, open now</span> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A branch's name in a list; it opens the dashboard of that branch. */
export function OpenBranch({ id, children }: { id: string; children: React.ReactNode }) {
  const { pending, choose } = useChooseBranch();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => choose(id, "/")}
      className="inline-flex min-h-11 items-center text-left font-semibold text-primary underline-offset-4 hover:underline"
    >
      {children}
    </button>
  );
}
