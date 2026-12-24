import Link from "next/link";
import { typeNames } from "@/content/hub/copy";
import { priceLabel } from "@/lib/hub/price";
import type { HubTool } from "@/lib/hub/types";

/** One line in a list of links: what it is, its name and what it costs. */
export function ToolRow({
  type,
  title,
  price,
  href,
  size = "md",
}: {
  type: string;
  title: string;
  price: string;
  href: string;
  size?: "md" | "lg";
}) {
  const className = `group flex items-baseline gap-4 ${size === "lg" ? "py-5" : "py-4"}`;
  const content = (
    <>
      <span className="w-[76px] shrink-0 text-[15px] text-ink-soft">{type}</span>
      <span
        className={`min-w-0 flex-1 text-ink group-hover:underline group-hover:underline-offset-4 ${size === "lg" ? "font-display text-[clamp(19px,2vw,24px)] leading-tight font-bold tracking-[-0.02em]" : "text-[17px] leading-snug font-semibold"}`}
      >
        {title}
      </span>
      <span className="shrink-0 font-bold text-primary">{price}</span>
    </>
  );
  return (
    <li className="border-t border-primary/25">
      {href.startsWith("http") ? (
        <a href={href} className={className}>
          {content}
        </a>
      ) : (
        <Link href={href} className={className}>
          {content}
        </Link>
      )}
    </li>
  );
}

export function toolRow(tool: HubTool) {
  return {
    type: typeNames[tool.type],
    title: tool.title,
    price: priceLabel(tool.priceCents),
    href: `/hub/${tool.slug}`,
  };
}
