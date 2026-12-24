import { Button } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import Link from "next/link";
import { hub, hubBand } from "@/content/hub/copy";
import { hubTools } from "@/lib/hub/catalog";
import type { HubTool } from "@/lib/hub/types";
import { Container } from "../layout";
import { ToolArt } from "./art";

/** The homepage's way into the Business Hub, for visitors who are not ready for software. */
export async function HubBand() {
  const tools = await hubTools();
  const shown = hubBand.slugs
    .map((slug) => tools.find((tool) => tool.slug === slug))
    .filter((tool): tool is HubTool => tool !== undefined)
    .slice(0, 3);
  const { lead } = hub.hero;
  return (
    <section aria-labelledby="hub-title" className="dark-surface bg-primary-dark text-white">
      <Container className="grid grid-cols-[minmax(0,1fr)] gap-10 py-[clamp(56px,7vw,100px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-center lg:gap-[88px]">
        <div className="flex flex-col items-start gap-5">
          <h2
            id="hub-title"
            className="text-[clamp(32px,4vw,52px)] leading-[1.06] font-extrabold tracking-[-0.03em]"
          >
            {hubBand.title}
          </h2>
          <p className="max-w-[440px] text-[clamp(18px,1.6vw,21px)] leading-normal text-on-dark">
            {tools.some((tool) => tool.type === "template")
              ? hubBand.withTemplates
              : hubBand.withoutTemplates}{" "}
            {tools.some((tool) => tool.priceCents > 0) ? lead.mostFree : lead.allFree}
          </p>
          <Button
            asChild
            size="lg"
            className="mt-3 bg-white text-primary-dark hover:bg-tint hover:text-primary-dark"
          >
            <Link href={hub.path}>{hubBand.button}</Link>
          </Button>
        </div>
        <ul className="border-b border-white/20">
          {shown.map((tool) => (
            <li key={tool.slug} className="border-t border-white/20">
              <Link
                href={`${hub.path}/${tool.slug}`}
                className="group flex items-center gap-5 py-4.5 text-white"
              >
                {/* The card's drawing at two fifths of its size. */}
                <div className="h-[84px] w-[104px] shrink-0 overflow-hidden rounded-xl">
                  <div className="w-[260px] [zoom:0.4]">
                    <ToolArt
                      art={tool.art}
                      className={cn(
                        "h-[210px] rounded-none",
                        tool.art.kind === "number" && "bg-primary",
                      )}
                    />
                  </div>
                </div>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-[clamp(19px,1.8vw,23px)] leading-tight font-bold tracking-[-0.02em] group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4">
                    {tool.title}
                  </span>
                  <span className="mt-1 block leading-snug text-on-dark">{tool.line}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
