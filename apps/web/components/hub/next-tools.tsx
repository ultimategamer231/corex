import { hubTools } from "@/lib/hub/catalog";
import type { HubTool } from "@/lib/hub/types";
import { Container } from "../layout";
import { ToolRow, toolRow } from "./tool-link";

type OtherLink = { type: string; title: string; price: string; href: string };

/** "Read next": a few large links at the end of a page. Leaves out what is not published. */
export async function NextTools({
  title,
  slugs,
  other = [],
}: {
  title: string;
  slugs: readonly string[];
  other?: OtherLink[];
}) {
  const tools = await hubTools();
  const rows = [
    ...slugs
      .map((slug) => tools.find((tool) => tool.slug === slug))
      .filter((tool): tool is HubTool => tool !== undefined)
      .map(toolRow),
    ...other,
  ];
  return (
    <section aria-labelledby="next-title" className="bg-tint print:hidden">
      <Container className="py-[clamp(56px,6vw,88px)]">
        <h2
          id="next-title"
          className="text-[clamp(28px,3vw,40px)] leading-[1.06] font-extrabold tracking-[-0.03em]"
        >
          {title}
        </h2>
        <ul className="mt-7 border-b border-primary/25">
          {rows.map((row) => (
            <ToolRow key={row.href} {...row} size="lg" />
          ))}
        </ul>
      </Container>
    </section>
  );
}
