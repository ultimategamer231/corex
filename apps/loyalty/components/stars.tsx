import { Star } from "lucide-react";

export function Stars({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted">Not yet</span>;
  return (
    <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
      <Star aria-hidden="true" className="size-4 fill-current text-warning" />
      {value}
      <span className="sr-only"> of 5 stars</span>
    </span>
  );
}
