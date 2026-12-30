"use client";

import { GlobalSearch, type SearchHit } from "@corex/ui/shell";
import { cn } from "@corex/ui/lib/utils";
import { Search } from "lucide-react";
import { words } from "@/words";

/** The search at the top of every page, with internet and without. */
export function FrameSearch({
  search,
  onOpen,
}: {
  search: (text: string) => Promise<SearchHit[]>;
  onOpen?: (hit: SearchHit) => void;
}) {
  return (
    <GlobalSearch
      search={search}
      onOpen={onOpen}
      groups={Object.entries(words.menu.found)}
      description={words.menu.searchAbout}
      placeholder={words.menu.searchFor}
      trigger={
        <button
          type="button"
          aria-keyshortcuts="Control+K Meta+K"
          className={cn(
            "text-menu-text inline-flex size-11 shrink-0 items-center justify-center rounded-[10px]",
            "transition-colors duration-150 hover:text-primary",
            "md:border-button-edge md:w-full md:max-w-[420px] md:min-w-0 md:shrink md:justify-start md:gap-2.5 md:border md:bg-background md:px-3.5 md:text-[15px] md:text-muted md:hover:border-primary md:hover:text-muted",
          )}
        >
          <Search className="size-5 shrink-0" aria-hidden="true" />
          <span className="sr-only md:not-sr-only md:min-w-0 md:text-left">
            <span className="sr-only">{words.menu.search}. </span>
            <span className="block truncate">{words.menu.searchFor}</span>
          </span>
        </button>
      }
    />
  );
}
