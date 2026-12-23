import { cn } from "../lib/utils";

/** A person's initials where a photo would be; the name must be beside it as text. */
export function Initials({
  name,
  size = "sm",
  className,
}: {
  name: string;
  size?: "sm" | "lg";
  className?: string;
}) {
  const words = name.split(/\s+/).filter(Boolean);
  const letters = `${words[0]?.[0] ?? ""}${words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : ""}`;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center bg-tint font-bold text-primary-dark uppercase",
        size === "lg"
          ? "size-16 rounded-2xl text-xl md:size-20 md:text-2xl"
          : "size-9 rounded-full text-[13px]",
        className,
      )}
    >
      {letters}
    </span>
  );
}
