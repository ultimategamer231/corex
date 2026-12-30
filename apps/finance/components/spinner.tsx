import { cn } from "@corex/ui/lib/utils";
import { LoaderCircle } from "lucide-react";

/** Turns while something is being done. The words beside it say what. */
export function Spinner({ className }: { className?: string }) {
  return (
    <LoaderCircle
      aria-hidden="true"
      className={cn("size-[18px] shrink-0 animate-spin motion-reduce:animate-none", className)}
    />
  );
}

/** "Saving", with the turning sign: what a button shows while it works. */
export function Working({ children }: { children: string }) {
  return (
    <>
      <Spinner />
      {children}
    </>
  );
}
