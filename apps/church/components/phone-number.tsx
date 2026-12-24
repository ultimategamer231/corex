import { formatPhone } from "@corex/core/phone";
import { cn } from "@corex/ui/lib/utils";
import { demoInstance } from "@/lib/demo";

/** A number to call. Plain text in the demo: a made-up number can be somebody's real one. */
export function PhoneNumber({
  phone,
  label,
  className,
}: {
  phone: string;
  /** For screen readers, where the number alone does not say whose it is. */
  label?: string;
  className?: string;
}) {
  if (demoInstance()) return <span className={className}>{formatPhone(phone)}</span>;
  return (
    <a
      href={`tel:${phone}`}
      aria-label={label}
      className={cn(
        "inline-flex min-h-11 items-center text-primary underline underline-offset-4",
        className,
      )}
    >
      {formatPhone(phone)}
    </a>
  );
}
