import { Button } from "@corex/ui/components/button";
import { ArrowRight } from "lucide-react";
import { freeTools, toolsUrl } from "@/content/free-tools";
import { Container } from "../layout";

/** The Business Hub's way to Corex Tools, once that is online. */
export function FreeTools({ live = freeTools.live }: { live?: boolean }) {
  if (!live) return null;
  return (
    <section aria-labelledby="free-tools-title" className="bg-tint">
      <Container className="grid grid-cols-[minmax(0,1fr)] gap-9 py-[clamp(56px,8vw,112px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-center lg:gap-[88px]">
        <div className="flex flex-col items-start gap-5">
          <h2
            id="free-tools-title"
            className="text-[clamp(30px,3.4vw,44px)] leading-[1.06] font-extrabold tracking-[-0.03em]"
          >
            {freeTools.title}
          </h2>
          <p className="max-w-[440px] text-[17px] leading-relaxed text-ink-soft">
            {freeTools.text}
          </p>
          <Button asChild variant="primary" size="lg">
            <a href={toolsUrl()}>{freeTools.button}</a>
          </Button>
        </div>
        <ul className="border-b border-primary/25">
          {freeTools.list.map((tool) => (
            <li key={tool.path} className="border-t border-primary/25">
              <a
                href={toolsUrl(tool.path)}
                className="group flex min-h-16 items-center justify-between gap-4 py-4 font-display text-[clamp(19px,1.8vw,23px)] leading-tight font-bold tracking-[-0.02em] text-ink"
              >
                <span className="group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4">
                  {tool.name}
                </span>
                <ArrowRight className="size-5 shrink-0 text-primary" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
