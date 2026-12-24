import { cn } from "@corex/ui/lib/utils";

/** The card in one line for lists: a dot per stamp, and the number. */
export function Stamps({ stamps, size }: { stamps: number; size: number }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span aria-hidden="true" className="inline-flex gap-[3px]">
        {Array.from({ length: size }, (_, i) => (
          <span
            key={i}
            className={cn(
              "size-2 rounded-full",
              i < stamps ? "bg-primary" : "border border-border-strong",
            )}
          />
        ))}
      </span>
      <span className="font-semibold tabular-nums">
        {stamps}
        <span className="font-normal text-muted"> of {size}</span>
      </span>
    </span>
  );
}
