import { cn } from "@corex/ui/lib/utils";
import { qrPath } from "@/lib/qr";

/** A QR code, always dark on white so every camera reads it. */
export function QrCode({
  text,
  label,
  className,
}: {
  text: string;
  /** What it is, for screen readers. */
  label: string;
  className?: string;
}) {
  const { size, path } = qrPath(text);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={cn("shrink-0 rounded-lg bg-white text-ink", className)}
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}
